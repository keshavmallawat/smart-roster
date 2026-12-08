import { coverCap, podOfProcess, type Ctx } from "./ctx";
import type { Cell, ISODate, Roster } from "./types";

export type CellGetter = (empId: string, date: ISODate) => Cell | undefined;

export function rosterGetter(r: Roster): CellGetter {
  return (e, d) => r.cells[e]?.[d];
}

export interface ProcDay {
  required: number;
  working: string[]; // primary staff who are working
  covers: string[]; // backups explicitly covering
  have: number;
  short: number;
}

export function procDay(ctx: Ctx, get: CellGetter, procId: string, date: ISODate): ProcDay {
  const required = ctx.req.get(procId)?.get(date) ?? 0;
  const prim = ctx.primaryEmps.get(procId) ?? [];
  const working = prim.filter((e) => get(e, date)?.status === "WORK");
  const covers: string[] = [];
  if (required > 0) {
    for (const [empId] of ctx.emp) {
      if (prim.includes(empId)) continue;
      const c = get(empId, date);
      if (c?.status === "WORK" && c.coverFor?.includes(procId)) covers.push(empId);
    }
  }
  const have = working.length + covers.length;
  return { required, working, covers, have, short: Math.max(0, required - have) };
}

export type CoverageMatrix = Record<string, Record<ISODate, ProcDay>>;

export function coverageMatrix(ctx: Ctx, roster: Roster): CoverageMatrix {
  const get = rosterGetter(roster);
  const out: CoverageMatrix = {};
  for (const p of ctx.data.processes) {
    const row: Record<ISODate, ProcDay> = {};
    for (const d of ctx.days) row[d] = procDay(ctx, get, p.id, d);
    out[p.id] = row;
  }
  return out;
}

export interface DayPlan {
  totalShort: number; // headcount still missing after best-effort cover
  assigned: Map<string, string[]>; // procId -> new cover employee ids
}

interface Edge { to: number; cap: number; rev: number }

/** Works out the best use of backups on one day.
 *  Existing explicit covers are honoured first. Remaining gaps are filled from backups
 *  who are working, trained for the process and under their cover limit. This is a
 *  maximum flow (source -> process -> backup -> sink), so a greedy pick can never block a
 *  better assignment, and one person fills at most one slot per process. */
export function planDay(ctx: Ctx, get: CellGetter, date: ISODate): DayPlan {
  const shortByProc: [string, number][] = [];
  for (const pid of ctx.openProcs.get(date) ?? []) {
    const s = procDay(ctx, get, pid, date).short;
    if (s > 0) shortByProc.push([pid, s]);
  }
  const assigned = new Map<string, string[]>();
  const totalNeeded = shortByProc.reduce((n, [, s]) => n + s, 0);
  if (!totalNeeded) return { totalShort: 0, assigned };

  // backups who are working today and still have cover capacity
  const pool: { id: string; cap: number; procs: Set<string>; weight: number }[] = [];
  for (const [empId] of ctx.emp) {
    const back = ctx.backupOf.get(empId);
    if (!back?.length) continue;
    const c = get(empId, date);
    if (c?.status !== "WORK") continue;
    const cap = coverCap(ctx, empId) - (c.coverFor?.length ?? 0);
    if (cap <= 0) continue;
    const prim = new Set(ctx.primaryOf.get(empId) ?? []);
    pool.push({ id: empId, cap, procs: new Set(back.filter((p) => !prim.has(p))), weight: ctx.primaryOf.get(empId)?.length ?? 0 });
  }
  pool.sort((a, b) => a.weight - b.weight || (a.id < b.id ? -1 : 1));

  const S = 0, T = 1;
  const n = 2 + shortByProc.length + pool.length;
  const g: Edge[][] = Array.from({ length: n }, () => []);
  const add = (u: number, v: number, cap: number) => {
    g[u].push({ to: v, cap, rev: g[v].length });
    g[v].push({ to: u, cap: 0, rev: g[u].length - 1 });
  };
  const pNode = (i: number) => 2 + i;
  const eNode = (j: number) => 2 + shortByProc.length + j;
  shortByProc.forEach(([pid, short], i) => {
    add(S, pNode(i), short);
    const pod = podOfProcess(ctx, pid);
    const order = pool.map((_, j) => j).filter((j) => pool[j].procs.has(pid));
    order.sort((a, b) => Number(ctx.emp.get(pool[a].id)?.podId !== pod) - Number(ctx.emp.get(pool[b].id)?.podId !== pod) || a - b);
    for (const j of order) add(pNode(i), eNode(j), 1);
  });
  pool.forEach((p, j) => add(eNode(j), T, p.cap));

  let flow = 0;
  for (;;) {
    const prev: [number, number][] = Array(n).fill(null as unknown as [number, number]);
    const seen = Array(n).fill(false);
    const queue = [S];
    seen[S] = true;
    for (let qi = 0; qi < queue.length && !seen[T]; qi++) {
      const u = queue[qi];
      g[u].forEach((e, k) => {
        if (e.cap > 0 && !seen[e.to]) {
          seen[e.to] = true;
          prev[e.to] = [u, k];
          queue.push(e.to);
        }
      });
    }
    if (!seen[T]) break;
    for (let v = T; v !== S; v = prev[v][0]) {
      const [u, k] = prev[v];
      g[u][k].cap -= 1;
      g[v][g[u][k].rev].cap += 1;
    }
    flow++;
  }

  shortByProc.forEach(([pid], i) => {
    for (const e of g[pNode(i)]) {
      if (e.to >= 2 + shortByProc.length && e.cap === 0) {
        const j = e.to - 2 - shortByProc.length;
        // forward edges have rev pointing at a reverse edge with cap 1 once used
        if (g[e.to][e.rev].cap === 1) {
          const list = assigned.get(pid) ?? [];
          list.push(pool[j].id);
          assigned.set(pid, list);
        }
      }
    }
  });
  return { totalShort: totalNeeded - flow, assigned };
}
