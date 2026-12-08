import { planDay, rosterGetter, type CellGetter } from "./coverage";
import { buildCtx, isFloater, maxConsec, naturalStatus, restRequired, type Ctx } from "./ctx";
import { diffDays, dow, type Week } from "./dates";
import type { AppData, Cell, ISODate, Month, Roster, Status } from "./types";

export interface Unplaced {
  employeeId: string;
  weekStart: ISODate;
  reason: string;
}
export interface GenerateResult {
  roster: Roster;
  /** weekly offs that could not be placed without breaking required coverage */
  unplaced: Unplaced[];
}
export interface GenerateOptions {
  /** An existing roster. Cells marked locked are kept exactly as they are. */
  keep?: Roster;
}

type Cells = Record<string, Record<ISODate, Cell>>;

/** Greedy placement with a repair pass.
 *
 *  1. Fixed days first: approved leave and comp-offs, locked cells, and days when
 *     none of the person's processes operate (client closed / public holiday).
 *  2. Weekly offs, tightest-staffed people first, floaters last. For each person we
 *     pick a weekday for the month (preference, fairness against pod and brand
 *     mates, and whether coverage survives every week), then place it week by week.
 *     A day is only used if required coverage still holds, counting what the
 *     backup pool can cover on that day.
 *  3. Repair: if someone could not be placed, try moving a colleague's weekly off.
 *  4. Runs longer than the consecutive-work limit get an extra weekly off.
 *  5. Remaining shortages are filled by matching backups to gaps.
 *
 *  Required coverage always beats a weekly off: when both can't hold, the weekly
 *  off is left unplaced and reported, never the coverage. */
export function generateRoster(data: AppData, month: Month, opts: GenerateOptions = {}): GenerateResult {
  const ctx = buildCtx(data, month);
  const cells: Cells = {};
  const keep = opts.keep && opts.keep.month === month ? opts.keep : undefined;

  for (const e of data.employees) {
    cells[e.id] = {};
    for (const d of ctx.days) {
      const prev = keep?.cells[e.id]?.[d];
      if (prev?.locked) {
        cells[e.id][d] = { ...prev, coverFor: prev.coverFor ? [...prev.coverFor] : undefined };
        continue;
      }
      const fx = ctx.fixed.get(e.id)?.get(d);
      cells[e.id][d] = { status: (fx ?? naturalStatus(ctx, e.id, d)) as Status };
    }
  }

  const get: CellGetter = (e, d) => cells[e]?.[d];
  const status = (e: string, d: ISODate) => cells[e][d].status;
  const mutable = (e: string, d: ISODate) => cells[e][d].status === "WORK" && !cells[e][d].locked && !cells[e][d].coverFor?.length;
  const set = (e: string, d: ISODate, s: Status) => {
    cells[e][d] = { ...cells[e][d], status: s };
  };

  // fairness bookkeeping: how many weekly offs already sit on each weekday
  const load = {
    co: Array(7).fill(0) as number[],
    pod: new Map<string, number[]>(),
    brand: new Map<string, number[]>(),
  };
  const bump = (m: Map<string, number[]>, k: string, w: number) => {
    const a = m.get(k) ?? Array(7).fill(0);
    a[w]++;
    m.set(k, a);
  };
  const brandsOf = (empId: string) =>
    [...new Set((ctx.primaryOf.get(empId) ?? []).map((p) => ctx.proc.get(p)!.brandId))];
  const own = new Map<string, number[]>();
  const noteLoad = (empId: string, d: ISODate) => {
    const w = dow(d);
    const o = own.get(empId) ?? Array(7).fill(0);
    o[w]++;
    own.set(empId, o);
    load.co[w]++;
    bump(load.pod, ctx.emp.get(empId)!.podId, w);
    for (const b of brandsOf(empId)) bump(load.brand, b, w);
  };
  for (const e of data.employees)
    for (const d of ctx.days) if (cells[e.id][d].status === "WO") noteLoad(e.id, d);

  /** Can this person take this day off with required coverage intact? */
  const feasible = (empId: string, d: ISODate): boolean => {
    if (!mutable(empId, d)) return false;
    const before = planDay(ctx, get, d).totalShort;
    set(empId, d, "WO");
    const after = planDay(ctx, get, d).totalShort;
    set(empId, d, "WORK");
    return after <= before;
  };

  /** Working days in a row immediately before this date (within the month). */
  const runBefore = (empId: string, d: ISODate): number => {
    let n = 0;
    let i = ctx.days.indexOf(d) - 1;
    for (; i >= 0 && status(empId, ctx.days[i]) === "WORK"; i--) n++;
    // A run that starts at day 1 depends on the unknown previous month; step 4 adds an
    // early weekly off if it is really too long, so don't distort the weekday pattern.
    return i < 0 ? 0 : n;
  };

  const restCount = (empId: string, w: Week) => w.days.filter((d) => status(empId, d) !== "WORK").length;

  const sharedScore = (empId: string, wd: number): number => {
    const e = ctx.emp.get(empId)!;
    let s = 0;
    const mine = own.get(empId)?.[wd] ?? 0; // never penalise a day for the person's own offs
    if (e.preferredOffDays.includes(wd)) s += 6;
    for (const b of brandsOf(empId)) s -= 2 * ((load.brand.get(b)?.[wd] ?? 0) - mine);
    s -= 1 * ((load.pod.get(e.podId)?.[wd] ?? 0) - mine);
    s -= 0.4 * (load.co[wd] - mine);
    return s;
  };

  const place = (empId: string, d: ISODate) => {
    set(empId, d, "WO");
    noteLoad(empId, d);
  };

  const unplaced: Unplaced[] = [];

  // Floaters first: their rest day is reserved up front and everyone else plans
  // around it. Then tightest-staffed first.
  const peak = (pid: string) => Math.max(0, ...ctx.days.map((d) => ctx.req.get(pid)?.get(d) ?? 0));
  const slack = (empId: string) => {
    const procs = ctx.primaryOf.get(empId) ?? [];
    if (!procs.length) return 99;
    return Math.min(...procs.map((p) => (ctx.primaryEmps.get(p)?.length ?? 0) + (ctx.backupEmps.get(p)?.length ?? 0) - peak(p)));
  };
  const order = [...data.employees].sort((a, b) => {
    const fa = isFloater(ctx, a.id) ? 1 : 0;
    const fb = isFloater(ctx, b.id) ? 1 : 0;
    return fb - fa || slack(a.id) - slack(b.id) || (a.id < b.id ? -1 : 1);
  });

  const needsOf = (empId: string) =>
    ctx.weeks.map((w) => ({
      w,
      need: Math.max(0, restRequired(ctx.emp.get(empId)!, w.days.length) - restCount(empId, w)),
    }));

  for (const e of order) {
    const needs = needsOf(e.id).filter((n) => n.need > 0);
    if (!needs.length) continue;
    const k = Math.max(...needs.map((n) => n.need));

    // 1) choose the weekday(s) for the month
    const scored = [0, 1, 2, 3, 4, 5, 6].map((wd) => {
      let cost = 0;
      for (const { w } of needs) {
        const day = w.days.find((d) => dow(d) === wd);
        if (!day) cost += 0.3;
        else if (!feasible(e.id, day)) cost += 1;
      }
      return { wd, score: sharedScore(e.id, wd) - 10 * cost };
    });
    scored.sort((a, b) => b.score - a.score || a.wd - b.wd);
    const bases: number[] = [];
    for (const s of scored) {
      if (bases.length >= k) break;
      if (bases.every((b) => Math.min((b - s.wd + 7) % 7, (s.wd - b + 7) % 7) >= 2) || bases.length === 0) bases.push(s.wd);
    }
    for (const s of scored) if (bases.length < k && !bases.includes(s.wd)) bases.push(s.wd);

    // 2) place week by week. Each candidate day is scored on: preference and fairness,
    //    closeness to the person's base weekday, and not stretching a run of working
    //    days past the limit.
    const lim = maxConsec(ctx, e.id);
    for (const { w, need } of needs) {
      let left = need;
      while (left > 0) {
        let best: { d: ISODate; s: number } | null = null;
        for (const d of w.days) {
          if (!feasible(e.id, d)) continue;
          const nearest = Math.min(...bases.map((b) => Math.min((b - dow(d) + 7) % 7, (dow(d) - b + 7) % 7)));
          let s = sharedScore(e.id, dow(d)) - nearest * 1.5 + (bases.includes(dow(d)) ? 4 : 0);
          if (runBefore(e.id, d) > lim) s -= 60;
          if (!best || s > best.s) best = { d, s };
        }
        if (!best) break;
        place(e.id, best.d);
        left--;
      }
      if (left > 0) unplaced.push({ employeeId: e.id, weekStart: w.start, reason: "No day keeps required coverage" });
    }
  }

  // 3) repair: free a day by moving a colleague's weekly off elsewhere in their week
  const weekOf = (d: ISODate) => ctx.weeks.find((w) => w.days.includes(d))!;
  const stillUnplaced: Unplaced[] = [];
  for (const u of unplaced) {
    const w = ctx.weeks.find((x) => x.start === u.weekStart)!;
    let fixedIt = false;
    for (const d of w.days) {
      if (!mutable(u.employeeId, d)) continue;
      for (const c of data.employees) {
        if (c.id === u.employeeId || cells[c.id][d].status !== "WO" || cells[c.id][d].locked) continue;
        set(c.id, d, "WORK");
        if (feasible(u.employeeId, d)) {
          const cw = weekOf(d);
          const alt = cw.days.find((d2) => d2 !== d && feasible(c.id, d2));
          // taking d for u must still hold after c works d and rests on alt
          if (alt) {
            // check that putting u off on d is consistent with c off on alt
            set(c.id, alt, "WO");
            if (feasible(u.employeeId, d)) {
              place(u.employeeId, d);
              noteLoad(c.id, alt);
              fixedIt = true;
              break;
            }
            set(c.id, alt, "WORK");
          }
        }
        set(c.id, d, "WO");
      }
      if (fixedIt) break;
    }
    if (!fixedIt) stillUnplaced.push(u);
  }

  // 4) consecutive-work limit: split long runs with an extra weekly off where possible
  for (const e of data.employees) {
    const lim = maxConsec(ctx, e.id);
    for (let guard = 0; guard < 6; guard++) {
      const run = longestRun(ctx, e.id, (d) => status(e.id, d) === "WORK");
      if (!run || run.len <= lim) break;
      let best: { d: ISODate; s: number } | null = null;
      for (let i = 0; i < run.len; i++) {
        const d = ctx.days[run.start + i];
        if (i > lim || run.len - 1 - i > lim * 2) continue;
        if (!feasible(e.id, d)) continue;
        const balance = -Math.abs(i - (run.len - 1) / 2) * 0.2;
        // prefer a day that leaves both halves within the limit, so one weekly off is enough
        const s = sharedScore(e.id, dow(d)) + balance - (run.len - 1 - i > lim ? 30 : 0);
        if (!best || s > best.s) best = { d, s };
      }
      if (!best) break;
      place(e.id, best.d);
    }
  }

  // 5) fill remaining gaps with backups
  for (const d of ctx.days) {
    const plan = planDay(ctx, get, d);
    for (const [pid, emps] of plan.assigned) {
      for (const empId of emps) {
        const c = cells[empId][d];
        cells[empId][d] = { ...c, coverFor: [...new Set([...(c.coverFor ?? []), pid])] };
      }
    }
  }

  const roster: Roster = {
    month,
    state: "draft",
    generatedAt: new Date().toISOString(),
    cells,
  };
  return { roster, unplaced: stillUnplaced };
}

/** Longest run of days satisfying `pred` (as index into ctx.days). */
export function longestRun(ctx: Ctx, _empId: string, pred: (d: ISODate) => boolean): { start: number; len: number } | null {
  let best: { start: number; len: number } | null = null;
  let start = -1;
  for (let i = 0; i <= ctx.days.length; i++) {
    const on = i < ctx.days.length && pred(ctx.days[i]);
    if (on && start < 0) start = i;
    if (!on && start >= 0) {
      const len = i - start;
      if (!best || len > best.len) best = { start, len };
      start = -1;
    }
  }
  return best;
}

/** Fill remaining coverage gaps in an existing roster using backups. Never touches
 *  cells that already hold a cover assignment. Returns the edits it made. */
export function autoCover(data: AppData, roster: Roster): { roster: Roster; added: number } {
  const ctx = buildCtx(data, roster.month);
  const next: Roster = structuredClone(roster);
  const get = rosterGetter(next);
  let added = 0;
  for (const d of ctx.days) {
    const plan = planDay(ctx, get, d);
    for (const [pid, emps] of plan.assigned) {
      for (const empId of emps) {
        const c = next.cells[empId][d];
        next.cells[empId][d] = { ...c, coverFor: [...new Set([...(c.coverFor ?? []), pid])] };
        added++;
      }
    }
  }
  return { roster: next, added };
}

export { diffDays };
