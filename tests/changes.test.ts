import { describe, expect, it } from "vitest";
import { applyAvailability, previewAvailability, previewRuleChange } from "@/lib/roster/changes";
import { applyEdits, autoRepair } from "@/lib/roster/suggest";
import { validateAll } from "@/lib/roster/validate";
import { baseline } from "./helpers";

describe("handling a change after the roster exists", () => {
  const { data, roster } = baseline();
  const snapshot = JSON.stringify({ data, roster });

  it("flags the gap when the only person on a 365-day brand is out, and offers a clean fix", () => {
    const imp = previewAvailability(data, roster, { employeeId: "e-vikram", type: "LEAVE", from: "2027-01-12", to: "2027-01-13" });
    const gaps = imp.introduced.filter((i) => i.code === "NO_COVERAGE");
    expect(gaps.map((g) => g.date)).toEqual(["2027-01-12", "2027-01-13"]);
    expect(imp.affected.find((a) => a.processId === "b06-cs")?.status).toBe("gap");
    const best = imp.fixes[gaps[0].id][0];
    expect(best.kind).toBe("COVER");
    expect(best.title).toContain("Farhan Ali");
    expect(best.eval).toMatchObject({ resolves: true, newErrors: 0 });
    // applying the fix really does bring the roster back to valid
    const fixed = applyEdits(imp.roster, imp.fixes[gaps[0].id][0].edits);
    const fixed2 = applyEdits(fixed, imp.fixes[gaps[1].id][0].edits);
    expect(validateAll(imp.data, fixed2).errors).toBe(0);
  });

  it("says the remaining team can cope when one of three people in a brand is out", () => {
    const imp = previewAvailability(data, roster, { employeeId: "e-neha", type: "LEAVE", from: "2027-01-05", to: "2027-01-08" });
    expect(imp.introduced.filter((i) => i.severity === "error")).toEqual([]);
    expect(imp.summary).toMatch(/absorb/i);
  });

  it("shows a cascade across brands when a floater is out, and does not hide what it cannot fix", () => {
    const imp = previewAvailability(data, roster, { employeeId: "e-farhan", type: "LEAVE", from: "2027-01-18", to: "2027-01-22" });
    const errs = imp.introduced.filter((i) => i.severity === "error");
    const brands = new Set(errs.map((e) => e.brandId));
    expect(brands.size).toBeGreaterThanOrEqual(3);
    const repaired = autoRepair(imp.data, imp.roster);
    // never makes things worse, and anything it cannot resolve safely stays flagged
    expect(repaired.remaining.length).toBeLessThanOrEqual(errs.length);
    expect(validateAll(imp.data, repaired.roster).errors).toBe(repaired.remaining.length);
    expect(repaired.remaining.length).toBeGreaterThan(0);
  });

  it("drops the cover a person was providing when they go on leave", () => {
    const d = Object.entries(roster.cells["e-farhan"]).find(([, c]) => c.coverFor?.length)![0];
    const out = applyAvailability(data, roster, { employeeId: "e-farhan", type: "LEAVE", from: d, to: d });
    expect(out.roster.cells["e-farhan"][d]).toEqual({ status: "LEAVE" });
  });

  it("evaluates a new brand requirement without regenerating anything", () => {
    const imp = previewRuleChange(data, roster, { processId: "b06-cs", dateMin: { "2027-01-20": 2 } });
    const issue = imp.introduced.find((i) => i.code === "UNDERSTAFFED" && i.date === "2027-01-20");
    expect(issue).toBeTruthy();
    expect(imp.fixes[issue!.id].some((f) => f.eval.resolves)).toBe(true);
  });

  it("previewing a change never mutates the live data or roster", () => {
    previewAvailability(data, roster, { employeeId: "e-isha", type: "LEAVE", from: "2027-01-20", to: "2027-01-22" });
    previewRuleChange(data, roster, { processId: "b06-cs", minStaff: 2 });
    expect(JSON.stringify({ data, roster })).toBe(snapshot);
  });

  it("auto-repair only applies fixes that create no new mandatory problem", () => {
    const imp = previewAvailability(data, roster, { employeeId: "e-isha", type: "LEAVE", from: "2027-01-20", to: "2027-01-22" });
    const before = validateAll(imp.data, imp.roster).errors;
    const rep = autoRepair(imp.data, imp.roster);
    expect(validateAll(imp.data, rep.roster).errors).toBeLessThanOrEqual(before);
    for (const a of rep.applied) expect(a.fix.eval.newErrors).toBe(0);
  });
});
