import { describe, expect, it } from "vitest";
import { CALENDAR_PRESETS } from "@/lib/roster/calendar";
import { buildCtx } from "@/lib/roster/ctx";
import { generateRoster } from "@/lib/roster/generate";
import { makeSeed } from "@/lib/roster/seed";
import { applyEdits } from "@/lib/roster/suggest";
import { dow, shiftMonth } from "@/lib/roster/dates";
import { validateAll, validateConfig, validateRoster } from "@/lib/roster/validate";
import type { AppData, Roster } from "@/lib/roster/types";
import { MONTH, baseline, bruteForceGaps } from "./helpers";

const gapsOf = (v: ReturnType<typeof validateRoster>) =>
  v.issues.filter((i) => i.code === "NO_COVERAGE" || i.code === "UNDERSTAFFED").map((i) => `${i.processId}@${i.date}`).sort();

describe("baseline roster for the sample company", () => {
  const { data, roster } = baseline();
  const v = validateAll(data, roster);

  it("has no mandatory problems", () => {
    expect(v.issues.filter((i) => i.severity === "error")).toEqual([]);
  });
  it("agrees with an independent brute-force coverage count", () => {
    expect(bruteForceGaps(data, roster)).toEqual([]);
    expect(gapsOf(v)).toEqual(bruteForceGaps(data, roster));
  });
  it("gives every person a rest day each full week and never more than 6 days in a row", () => {
    const ctx = buildCtx(data, MONTH);
    for (const e of data.employees) {
      for (const w of ctx.weeks.filter((x) => x.days.length === 7)) {
        expect(w.days.some((d) => roster.cells[e.id][d].status !== "WORK"), `${e.name} ${w.start}`).toBe(true);
      }
      let run = 0;
      for (const d of ctx.days) {
        run = roster.cells[e.id][d].status === "WORK" ? run + 1 : 0;
        expect(run, `${e.name} ${d}`).toBeLessThanOrEqual(6);
      }
    }
  });
  it("honours approved leave and comp-offs, and ignores pending requests", () => {
    expect(roster.cells["e-neha"]["2027-01-18"].status).toBe("LEAVE");
    expect(roster.cells["e-neha"]["2027-01-19"].status).toBe("LEAVE");
    expect(roster.cells["e-divya"]["2027-01-04"].status).toBe("COMP");
    expect(roster.cells["e-vikram"]["2027-01-12"].status).not.toBe("LEAVE"); // still pending
  });
  it("closes Sunday/holiday brands on those days and keeps 365-day brands open", () => {
    expect(roster.cells["e-anjali"]["2027-01-03"].status).toBe("CLOSED"); // Sunday, Sundays-off brand
    expect(roster.cells["e-anjali"]["2027-01-26"].status).toBe("PH");
    expect(roster.cells["e-rahul"]["2027-01-26"].status).toBe("PH"); // daily except holidays
    expect(["WORK", "WO"]).toContain(roster.cells["e-priya"]["2027-01-26"].status); // 365 brand
  });
  it("only uses backups for processes they are trained on, within their cover limit", () => {
    const ctx = buildCtx(data, MONTH);
    for (const e of data.employees)
      for (const c of Object.values(roster.cells[e.id])) {
        if (!c.coverFor?.length) continue;
        expect(c.status).toBe("WORK");
        expect(c.coverFor.length).toBeLessThanOrEqual(e.coverCapacity ?? 1);
        for (const p of c.coverFor) expect(ctx.backupOf.get(e.id)).toContain(p);
      }
  });
  it("meets the special-day minimums (two people on SilkRoute during the sale)", () => {
    expect(v.coverage["b14-cs"]["2027-01-25"].have).toBeGreaterThanOrEqual(2);
    expect(v.coverage["b10-ndr"]["2027-01-11"].have).toBeGreaterThanOrEqual(2); // Mondays need two
  });
  it("is deterministic", () => {
    const again = generateRoster(makeSeed(), MONTH).roster;
    expect(again.cells).toEqual(roster.cells);
  });
  it("different people in the same shared brand do not share a weekly-off pattern", () => {
    const wos = (id: string) => Object.entries(roster.cells[id]).filter(([, c]) => c.status === "WO").map(([d]) => dow(d));
    const common = wos("e-neha").filter((w) => wos("e-pooja").includes(w));
    expect(common.length).toBeLessThan(wos("e-neha").length);
  });
  it("only soft preferences are left unmet", () => {
    const soft = v.issues.filter((i) => i.severity === "warning");
    expect(soft.every((i) => i.tier === "preference")).toBe(true);
  });
});

describe("other months", () => {
  it("also generates without mandatory problems", () => {
    const data = makeSeed();
    for (let i = -1; i <= 9; i++) {
      const month = shiftMonth(MONTH, i);
      const { roster, unplaced } = generateRoster(data, month);
      const errs = validateAll(data, roster).issues.filter((x) => x.severity === "error");
      expect(errs.map((x) => x.message), month).toEqual([]);
      expect(unplaced, month).toEqual([]);
    }
  });
});

describe("validator catches bad manual edits", () => {
  const { data, roster } = baseline();
  const ctx = buildCtx(data, MONTH);
  const find = (id: string, from: Roster = roster) => ctx.days.find((d) => from.cells[id][d].status === "WORK" && !from.cells[id][d].coverFor)!;

  it("flags a single-employee brand left uncovered, naming the cause", () => {
    const d = find("e-vikram");
    const edited = applyEdits(roster, [{ employeeId: "e-vikram", date: d, cell: { status: "WO" } }]);
    const v = validateRoster(data, edited);
    const issue = v.issues.find((i) => i.code === "NO_COVERAGE" && i.processId === "b06-cs" && i.date === d);
    expect(issue).toBeTruthy();
    expect(issue!.detail.join(" ")).toContain("Vikram Singh");
    expect(gapsOf(v)).toEqual(bruteForceGaps(data, edited));
  });
  it("flags work rostered on approved leave", () => {
    const edited = applyEdits(roster, [{ employeeId: "e-neha", date: "2027-01-18", cell: { status: "WORK" } }]);
    expect(validateRoster(data, edited).issues.some((i) => i.code === "AVAILABILITY_CONFLICT")).toBe(true);
  });
  it("flags a backup covering more than their limit, or while off", () => {
    const d = find("e-isha");
    const over = applyEdits(roster, [{ employeeId: "e-isha", date: d, cell: { status: "WORK", coverFor: ["b01-cs", "b01-acc", "b02-cs", "b02-ndr", "b05-acc"] } }]);
    expect(validateRoster(data, over).issues.some((i) => i.code === "COVER_OVERLOAD")).toBe(true);
    const off = applyEdits(roster, [{ employeeId: "e-isha", date: d, cell: { status: "WO", coverFor: ["b01-cs"] } }]);
    expect(validateRoster(data, off).issues.some((i) => i.code === "COVER_NOT_WORKING")).toBe(true);
  });
  it("warns, but does not block, when an untrained person covers", () => {
    const d = find("e-anjali");
    const edited = applyEdits(roster, [{ employeeId: "e-anjali", date: d, cell: { status: "WORK", coverFor: ["b06-cs"] } }]);
    const w = validateRoster(data, edited).issues.find((i) => i.code === "UNTRAINED_COVER");
    expect(w?.severity).toBe("warning");
  });
  it("flags more than six working days in a row and a missing weekly off", () => {
    const edits = ctx.days.slice(0, 14).map((d) => ({ employeeId: "e-priya", date: d, cell: { status: "WORK" as const } }));
    const v = validateRoster(data, applyEdits(roster, edits));
    expect(v.issues.some((i) => i.code === "MAX_CONSECUTIVE" && i.employeeId === "e-priya")).toBe(true);
    expect(v.issues.some((i) => i.code === "WEEKLY_OFF_SHORTFALL" && i.employeeId === "e-priya")).toBe(true);
  });
  it("detects people missing from the roster", () => {
    const partial: Roster = { ...roster, cells: { ...roster.cells } };
    delete partial.cells["e-uma"];
    expect(validateRoster(data, partial).issues.some((i) => i.code === "BROKEN_REFERENCE")).toBe(true);
  });
});

describe("one employee, no backup (single-resource brand)", () => {
  const solo = (calendar = CALENDAR_PRESETS.ALL_365.rule, withFloater = false): AppData => ({
    pods: [{ id: "p", name: "Pod", leadId: "lead" }],
    brands: [{ id: "b", name: "Solo Brand", podId: "p" }],
    processes: [{ id: "b-cs", brandId: "b", name: "CS", calendar, minStaff: 1 }],
    employees: [
      { id: "lead", name: "Lead", podId: "p", weeklyOffsPerWeek: 1, preferredOffDays: [] },
      { id: "solo", name: "Solo", podId: "p", weeklyOffsPerWeek: 1, preferredOffDays: [0] },
      ...(withFloater ? [{ id: "flo", name: "Floater", podId: "p", weeklyOffsPerWeek: 1, preferredOffDays: [], coverCapacity: 2 }] : []),
    ],
    assignments: [
      { id: "a1", employeeId: "solo", processId: "b-cs", kind: "primary", allocation: 100 },
      ...(withFloater ? [{ id: "a2", employeeId: "flo", processId: "b-cs", kind: "backup" as const, allocation: 0 }] : []),
    ],
    holidays: [], availability: [],
    settings: { defaultCalendar: CALENDAR_PRESETS.SUN_PH_OFF.rule, maxConsecutiveWork: 6 },
  });

  it("keeps required coverage and reports the missing weekly offs instead of breaking coverage", () => {
    const data = solo();
    const { roster, unplaced } = generateRoster(data, "2027-03");
    const v = validateAll(data, roster);
    expect(unplaced.length).toBeGreaterThan(0);
    expect(gapsOf(v)).toEqual([]); // coverage first
    expect(v.issues.some((i) => i.code === "WEEKLY_OFF_SHORTFALL")).toBe(true);
    expect(v.issues.some((i) => i.code === "SINGLE_POINT_OF_FAILURE" && i.severity === "warning")).toBe(true);
  });
  it("is fine when the brand closes on Sundays (Sunday is the rest day)", () => {
    const data = solo(CALENDAR_PRESETS.SUN_PH_OFF.rule);
    const { roster, unplaced } = generateRoster(data, "2027-03");
    expect(unplaced).toEqual([]);
    expect(validateAll(data, roster).errors).toBe(0);
  });
  it("is fine once a trained floater exists", () => {
    const data = solo(CALENDAR_PRESETS.ALL_365.rule, true);
    const { roster, unplaced } = generateRoster(data, "2027-03");
    expect(unplaced).toEqual([]);
    expect(validateAll(data, roster).errors).toBe(0);
  });
  it("lets coverage beat a preferred weekly-off day, and only warns about it", () => {
    const data = solo(CALENDAR_PRESETS.ALL_365.rule, true);
    const { roster } = generateRoster(data, "2027-03");
    const v = validateAll(data, roster);
    expect(v.errors).toBe(0);
    for (const i of v.issues.filter((x) => x.code === "PREFERENCE_MISSED")) expect(i.tier).toBe("preference");
  });
  it("flags requirements that nobody can ever meet", () => {
    const data = solo();
    data.processes[0].dateMin = { "2027-03-10": 3 };
    expect(validateConfig(data).some((i) => i.code === "IMPOSSIBLE_REQUIREMENT")).toBe(true);
  });
});

describe("regeneration keeps manager decisions", () => {
  it("keeps locked cells exactly as they were", () => {
    const { data, roster } = baseline();
    const locked = structuredClone(roster);
    locked.cells["e-rahul"]["2027-01-13"] = { status: "WO", locked: true };
    const again = generateRoster(data, MONTH, { keep: locked }).roster;
    expect(again.cells["e-rahul"]["2027-01-13"]).toEqual({ status: "WO", locked: true });
    expect(validateAll(data, again).errors).toBe(0);
  });
});
