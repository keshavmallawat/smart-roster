import { operates, requiredStaff } from "./calendar";
import { clippedWeeks, monthDays, rangeDays, type Week } from "./dates";
import type { AppData, Brand, Employee, ISODate, Month, Pod, Process } from "./types";

/** Read-only indexes built once per (data, month). All scheduling code works off this. */
export interface Ctx {
  data: AppData;
  month: Month;
  days: ISODate[];
  weeks: Week[];
  holidays: Set<ISODate>;
  holidayName: Map<ISODate, string>;
  emp: Map<string, Employee>;
  proc: Map<string, Process>;
  brand: Map<string, Brand>;
  pod: Map<string, Pod>;
  primaryOf: Map<string, string[]>; // employee -> process ids
  backupOf: Map<string, string[]>;
  primaryEmps: Map<string, string[]>; // process -> employee ids
  backupEmps: Map<string, string[]>;
  /** approved leave / comp-off per employee per date */
  fixed: Map<string, Map<ISODate, "LEAVE" | "COMP">>;
  /** required headcount per process per date (0 = closed) */
  req: Map<string, Map<ISODate, number>>;
  /** processes that need people on a date */
  openProcs: Map<ISODate, string[]>;
}

function push<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
}

export function buildCtx(data: AppData, month: Month): Ctx {
  const days = monthDays(month);
  const holidays = new Set(data.holidays.map((h) => h.date));
  const holidayName = new Map(data.holidays.map((h) => [h.date, h.name] as const));
  const emp = new Map(data.employees.map((e) => [e.id, e] as const));
  const proc = new Map(data.processes.map((p) => [p.id, p] as const));
  const brand = new Map(data.brands.map((b) => [b.id, b] as const));
  const pod = new Map(data.pods.map((p) => [p.id, p] as const));

  const primaryOf = new Map<string, string[]>();
  const backupOf = new Map<string, string[]>();
  const primaryEmps = new Map<string, string[]>();
  const backupEmps = new Map<string, string[]>();
  for (const a of data.assignments) {
    if (!emp.has(a.employeeId) || !proc.has(a.processId)) continue;
    if (a.kind === "primary") {
      push(primaryOf, a.employeeId, a.processId);
      push(primaryEmps, a.processId, a.employeeId);
    } else {
      push(backupOf, a.employeeId, a.processId);
      push(backupEmps, a.processId, a.employeeId);
    }
  }

  const fixed = new Map<string, Map<ISODate, "LEAVE" | "COMP">>();
  for (const av of data.availability) {
    if (av.status !== "approved") continue;
    for (const d of rangeDays(av.from, av.to)) {
      if (!d.startsWith(month)) continue;
      let m = fixed.get(av.employeeId);
      if (!m) fixed.set(av.employeeId, (m = new Map()));
      m.set(d, av.type === "LEAVE" ? "LEAVE" : "COMP");
    }
  }

  const req = new Map<string, Map<ISODate, number>>();
  const openProcs = new Map<ISODate, string[]>();
  for (const p of data.processes) {
    const m = new Map<ISODate, number>();
    for (const d of days) {
      const r = requiredStaff(p, d, holidays);
      m.set(d, r);
      if (r > 0) push(openProcs, d, p.id);
    }
    req.set(p.id, m);
  }

  return {
    data, month, days, weeks: clippedWeeks(days), holidays, holidayName, emp, proc, brand, pod,
    primaryOf, backupOf, primaryEmps, backupEmps, fixed, req, openProcs,
  };
}

export type Natural = "WORK" | "PH" | "CLOSED";

/** What a person's day looks like before any weekly off is placed:
 *  work if any process they staff is operating, otherwise a closed/holiday day. */
export function naturalStatus(ctx: Ctx, empId: string, date: ISODate): Natural {
  const prim = ctx.primaryOf.get(empId) ?? [];
  const back = ctx.backupOf.get(empId) ?? [];
  const procs = prim.length ? prim : back;
  let open: boolean;
  if (procs.length) {
    open = procs.some((pid) => (ctx.req.get(pid)?.get(date) ?? 0) > 0 || operates(ctx.proc.get(pid)!.calendar, date, ctx.holidays));
  } else {
    open = operates(ctx.data.settings.defaultCalendar, date, ctx.holidays);
  }
  if (open) return "WORK";
  return ctx.holidays.has(date) ? "PH" : "CLOSED";
}

export function isFloater(ctx: Ctx, empId: string): boolean {
  return !(ctx.primaryOf.get(empId)?.length) && !!ctx.backupOf.get(empId)?.length;
}
export function coverCap(ctx: Ctx, empId: string): number {
  return ctx.emp.get(empId)?.coverCapacity ?? 1;
}
export function maxConsec(ctx: Ctx, empId: string): number {
  return ctx.emp.get(empId)?.maxConsecutive ?? ctx.data.settings.maxConsecutiveWork;
}
/** Rest days a person needs in a week. Only full Monday-Sunday weeks inside the month
 *  count in full. A partial week at the start or end of a month continues into the
 *  neighbouring month's roster, so it is prorated downwards (usually 0) and the
 *  consecutive-working-days limit protects people across the boundary. */
export function restRequired(e: Employee, daysInWeek: number): number {
  return Math.floor((e.weeklyOffsPerWeek * daysInWeek) / 7 + 1e-9);
}
export function podOfProcess(ctx: Ctx, procId: string): string | undefined {
  const p = ctx.proc.get(procId);
  return p ? ctx.brand.get(p.brandId)?.podId : undefined;
}
export function procLabel(ctx: Ctx, procId: string): string {
  const p = ctx.proc.get(procId);
  if (!p) return procId;
  return `${ctx.brand.get(p.brandId)?.name ?? p.brandId} · ${p.name}`;
}
