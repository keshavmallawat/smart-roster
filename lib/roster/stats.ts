import { buildCtx } from "./ctx";
import { dow } from "./dates";
import type { AppData, Roster, Status } from "./types";
import type { CoverageMatrix } from "./coverage";

export interface EmpStats {
  employeeId: string;
  counts: Record<Status, number>;
  cover: number;
  sundaysOff: number;
  publicHolidaysWorked: number;
}

export function employeeStats(data: AppData, roster: Roster): Record<string, EmpStats> {
  const ctx = buildCtx(data, roster.month);
  const out: Record<string, EmpStats> = {};
  for (const e of data.employees) {
    const counts: Record<Status, number> = { WORK: 0, WO: 0, PH: 0, LEAVE: 0, COMP: 0, CLOSED: 0 };
    let cover = 0, sundaysOff = 0, phw = 0;
    for (const d of ctx.days) {
      const c = roster.cells[e.id]?.[d];
      if (!c) continue;
      counts[c.status]++;
      if (c.coverFor?.length) cover++;
      if (c.status !== "WORK" && dow(d) === 0) sundaysOff++;
      if (c.status === "WORK" && ctx.holidays.has(d)) phw++;
    }
    out[e.id] = { employeeId: e.id, counts, cover, sundaysOff, publicHolidaysWorked: phw };
  }
  return out;
}

export function coverageSummary(coverage: CoverageMatrix): { required: number; met: number; pct: number } {
  let required = 0, met = 0;
  for (const row of Object.values(coverage))
    for (const pd of Object.values(row)) {
      if (pd.required > 0) {
        required++;
        if (pd.have >= pd.required) met++;
      }
    }
  return { required, met, pct: required ? Math.round((met / required) * 1000) / 10 : 100 };
}
