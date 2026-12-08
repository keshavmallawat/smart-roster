import { describe, expect, it } from "vitest";
import { CALENDAR_PRESETS, operates, presetOf, requiredStaff } from "@/lib/roster/calendar";
import { clippedWeeks, dow, monthDays, mondayOf, shiftMonth } from "@/lib/roster/dates";
import { makeSeed } from "@/lib/roster/seed";
import { validateConfig } from "@/lib/roster/validate";

describe("dates", () => {
  it("lists month days and handles leap years", () => {
    expect(monthDays("2027-01")).toHaveLength(31);
    expect(monthDays("2028-02")).toHaveLength(29);
    expect(monthDays("2027-02")).toHaveLength(28);
  });
  it("knows weekdays (1 Jan 2027 is a Friday)", () => {
    expect(dow("2027-01-01")).toBe(5);
    expect(dow("2027-01-03")).toBe(0);
    expect(mondayOf("2027-01-03")).toBe("2026-12-28");
  });
  it("clips weeks to the month", () => {
    const w = clippedWeeks(monthDays("2027-01"));
    expect(w[0].days).toEqual(["2027-01-01", "2027-01-02", "2027-01-03"]);
    expect(w[1].days).toHaveLength(7);
    expect(w.at(-1)!.days).toHaveLength(7);
    expect(shiftMonth("2027-12", 1)).toBe("2028-01");
  });
});

describe("operating calendars", () => {
  const hol = new Set(["2027-01-26"]); // a Tuesday
  it("365-day runs on Sundays and holidays", () => {
    const r = CALENDAR_PRESETS.ALL_365.rule;
    expect(operates(r, "2027-01-03", hol)).toBe(true);
    expect(operates(r, "2027-01-26", hol)).toBe(true);
  });
  it("daily-except-holidays runs Sundays but not holidays", () => {
    const r = CALENDAR_PRESETS.DAILY_EXCEPT_PH.rule;
    expect(operates(r, "2027-01-03", hol)).toBe(true);
    expect(operates(r, "2027-01-26", hol)).toBe(false);
  });
  it("Sundays-and-holidays-off closes both", () => {
    const r = CALENDAR_PRESETS.SUN_PH_OFF.rule;
    expect(operates(r, "2027-01-03", hol)).toBe(false);
    expect(operates(r, "2027-01-26", hol)).toBe(false);
    expect(operates(r, "2027-01-04", hol)).toBe(true);
  });
  it("recognises presets and custom rules", () => {
    expect(presetOf(CALENDAR_PRESETS.SUN_PH_OFF.rule)).toBe("SUN_PH_OFF");
    expect(presetOf({ closedWeekdays: [6], operatesOnHolidays: true })).toBe("CUSTOM");
  });
  it("date override beats weekday override beats base minimum; closed days need nobody", () => {
    const p = { id: "p", brandId: "b", name: "CS", calendar: CALENDAR_PRESETS.SUN_PH_OFF.rule, minStaff: 1, weekdayMin: { 1: 2 }, dateMin: { "2027-01-11": 3 } };
    expect(requiredStaff(p, "2027-01-05", hol)).toBe(1);
    expect(requiredStaff(p, "2027-01-04", hol)).toBe(2);
    expect(requiredStaff(p, "2027-01-11", hol)).toBe(3);
    expect(requiredStaff(p, "2027-01-03", hol)).toBe(0);
  });
});

describe("sample data", () => {
  const data = makeSeed();
  const staffPerBrand = data.brands.map((b) => {
    const procs = data.processes.filter((p) => p.brandId === b.id).map((p) => p.id);
    const emps = new Set(data.assignments.filter((a) => a.kind === "primary" && procs.includes(a.processId)).map((a) => a.employeeId));
    return { brand: b.id, n: emps.size };
  });
  it("has at least 30 employees, several brands, pods and processes", () => {
    expect(data.employees.length).toBeGreaterThanOrEqual(30);
    expect(data.brands.length).toBeGreaterThanOrEqual(15);
    expect(data.pods.length).toBeGreaterThanOrEqual(3);
  });
  it("about 80% of brands have exactly one employee, the rest two or three", () => {
    const single = staffPerBrand.filter((s) => s.n === 1).length / staffPerBrand.length;
    expect(single).toBeGreaterThanOrEqual(0.75);
    expect(single).toBeLessThanOrEqual(0.85);
    for (const s of staffPerBrand.filter((x) => x.n !== 1)) expect([2, 3]).toContain(s.n);
  });
  it("covers every staffing pattern the brief asks for", () => {
    const procEmps = (pid: string) => data.assignments.filter((a) => a.processId === pid && a.kind === "primary").length;
    expect(data.processes.some((p) => procEmps(p.id) > 1)).toBe(true); // shared process
    const brandsPerEmp = new Map<string, Set<string>>();
    for (const a of data.assignments.filter((x) => x.kind === "primary")) {
      const b = data.processes.find((p) => p.id === a.processId)!.brandId;
      brandsPerEmp.set(a.employeeId, (brandsPerEmp.get(a.employeeId) ?? new Set()).add(b));
    }
    expect([...brandsPerEmp.values()].some((s) => s.size > 1)).toBe(true); // person on several brands
    expect(data.processes.some((p) => p.weekdayMin || p.dateMin)).toBe(true); // special-day minimums
    const kinds = new Set(data.processes.map((p) => presetOf(p.calendar)));
    expect(kinds).toEqual(new Set(["ALL_365", "DAILY_EXCEPT_PH", "SUN_PH_OFF"]));
  });
  it("has no configuration errors", () => {
    expect(validateConfig(data).filter((i) => i.severity === "error")).toEqual([]);
  });
});
