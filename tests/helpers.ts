import { CALENDAR_PRESETS } from "@/lib/roster/calendar";
import { monthDays } from "@/lib/roster/dates";
import type { Assignment, Employee, Process } from "@/lib/roster/types";
import { buildCtx } from "@/lib/roster/ctx";
import { generateRoster } from "@/lib/roster/generate";
import { makeSeed } from "@/lib/roster/seed";
import type { AppData, Roster } from "@/lib/roster/types";

export const MONTH = "2027-01";
export function baseline(): { data: AppData; roster: Roster } {
  const data = makeSeed();
  return { data, roster: generateRoster(data, MONTH).roster };
}

/** Independent re-computation of coverage straight from the cells, without using any
 *  of the validator or planner code. Used to cross-check the validator. */
export function bruteForceGaps(data: AppData, roster: Roster): string[] {
  const ctx = buildCtx(data, roster.month);
  const gaps: string[] = [];
  for (const p of data.processes) {
    const primary = data.assignments.filter((a) => a.processId === p.id && a.kind === "primary").map((a) => a.employeeId);
    for (const d of ctx.days) {
      const dt = new Date(`${d}T00:00:00Z`);
      const closedDay = p.calendar.closedWeekdays.includes(dt.getUTCDay());
      const hol = data.holidays.some((h) => h.date === d);
      if (closedDay || (hol && !p.calendar.operatesOnHolidays)) continue;
      const need = p.dateMin?.[d] ?? p.weekdayMin?.[dt.getUTCDay()] ?? p.minStaff;
      let have = 0;
      for (const e of data.employees) {
        const c = roster.cells[e.id][d];
        if (c.status !== "WORK") continue;
        if (primary.includes(e.id) || c.coverFor?.includes(p.id)) have++;
      }
      if (have < need) gaps.push(`${p.id}@${d}`);
    }
  }
  return gaps.sort();
}

/** Small seeded PRNG so fuzz tests are reproducible. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const FUZZ_MONTH = "2027-03";
const CALS = Object.values(CALENDAR_PRESETS).map((p) => p.rule);

export function randomCompany(seed: number): AppData {
  const r = rng(seed);
  const int = (a: number, b: number) => a + Math.floor(r() * (b - a + 1));
  const pods = [{ id: "p1", name: "P1", leadId: "lead1" }, { id: "p2", name: "P2", leadId: "lead2" }];
  const employees: Employee[] = [
    { id: "lead1", name: "Lead 1", podId: "p1", weeklyOffsPerWeek: 1, preferredOffDays: [] },
    { id: "lead2", name: "Lead 2", podId: "p2", weeklyOffsPerWeek: 1, preferredOffDays: [] },
  ];
  const brands = [];
  const processes: Process[] = [];
  const assignments: Assignment[] = [];
  let a = 0;
  let e = 0;
  for (let b = 0; b < int(3, 6); b++) {
    const podId = r() < 0.5 ? "p1" : "p2";
    brands.push({ id: `b${b}`, name: `B${b}`, podId });
    const staff: string[] = [];
    for (let i = 0; i < (r() < 0.7 ? 1 : int(2, 3)); i++) {
      const id = `e${e++}`;
      staff.push(id);
      employees.push({ id, name: id, podId, weeklyOffsPerWeek: r() < 0.15 ? 2 : 1, preferredOffDays: r() < 0.5 ? [int(0, 6)] : [] });
    }
    for (let k = 0; k < int(1, 3); k++) {
      const pid = `b${b}-p${k}`;
      processes.push({ id: pid, brandId: `b${b}`, name: `P${k}`, calendar: CALS[int(0, 2)], minStaff: r() < 0.15 ? 2 : 1 });
      const owners = staff.length === 1 ? staff : staff.filter(() => r() < 0.6);
      for (const o of owners.length ? owners : [staff[0]]) assignments.push({ id: `a${a++}`, employeeId: o, processId: pid, kind: "primary", allocation: 50 });
    }
  }
  for (let f = 0; f < int(0, 2); f++) {
    const id = `f${f}`;
    employees.push({ id, name: id, podId: f % 2 ? "p1" : "p2", weeklyOffsPerWeek: 1, preferredOffDays: [], coverCapacity: int(2, 4) });
    for (const p of processes) if (r() < 0.45) assignments.push({ id: `a${a++}`, employeeId: id, processId: p.id, kind: "backup", allocation: 0 });
  }
  const days = monthDays(FUZZ_MONTH);
  const availability = Array.from({ length: int(0, 4) }, (_, i) => {
    const from = days[int(0, days.length - 3)];
    return { id: `v${i}`, employeeId: employees[int(2, employees.length - 1)].id, type: "LEAVE" as const, from, to: days[Math.min(days.length - 1, days.indexOf(from) + int(0, 2))], status: "approved" as const };
  });
  return {
    pods, brands, processes, employees, assignments, availability,
    holidays: [{ date: "2027-03-22", name: "Holiday" }],
    settings: { defaultCalendar: CALENDAR_PRESETS.SUN_PH_OFF.rule, maxConsecutiveWork: 6 },
  };
}

