"use client";

import { useMemo } from "react";
import { buildCtx, isFloater, procLabel } from "@/lib/roster/ctx";
import { DOW, dayNum, dow, parseDate, prettyDate } from "@/lib/roster/dates";
import { employeeStats } from "@/lib/roster/stats";
import { scopeMembers, type Scope } from "@/lib/roster/scope";
import type { AppData, Cell, ISODate, Issue, Roster, Status } from "@/lib/roster/types";
import type { Validation } from "@/lib/roster/validate";
import { STATUS_TEXT } from "@/lib/roster/validate";
import { cx, Pill } from "./ui";

const STYLE: Record<Status, string> = {
  WORK: "bg-emerald-50 text-emerald-800",
  WO: "bg-amber-100 text-amber-900",
  PH: "bg-violet-100 text-violet-800",
  LEAVE: "bg-sky-100 text-sky-800",
  COMP: "bg-indigo-100 text-indigo-800",
  CLOSED: "bg-zinc-100 text-zinc-400",
};
const SHORT: Record<Status, string> = { WORK: "W", WO: "WO", PH: "PH", LEAVE: "L", COMP: "C", CLOSED: "·" };

export type Selection = { kind: "cell"; empId: string; date: ISODate } | { kind: "cov"; procId: string; date: ISODate } | null;

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-600">
      {(Object.keys(STYLE) as Status[]).map((s) => (
        <span key={s} className="inline-flex items-center gap-1">
          <span className={cx("inline-block rounded px-1.5 py-0.5 font-medium", STYLE[s])}>{SHORT[s]}</span>
          {s === "CLOSED" ? "closed for their clients" : STATUS_TEXT[s]}
        </span>
      ))}
      <span className="inline-flex items-center gap-1"><span className="inline-block rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-800">W+</span>covering another process</span>
      <span className="inline-flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm ring-2 ring-red-500" />has a blocking problem</span>
    </div>
  );
}

function ProblemIndex(issues: Issue[]) {
  const emp = new Set<string>();
  const cov = new Set<string>();
  for (const i of issues) {
    if (i.severity !== "error") continue;
    if (i.employeeId && i.date) emp.add(`${i.employeeId}|${i.date}`);
    if (i.processId && i.date) cov.add(`${i.processId}|${i.date}`);
  }
  return { emp, cov };
}

export function RosterGrid({
  data, roster, validation, scope, selection, onSelect,
}: { data: AppData; roster: Roster; validation: Validation; scope: Scope; selection: Selection; onSelect: (s: Selection) => void }) {
  const ctx = useMemo(() => buildCtx(data, roster.month), [data, roster.month]);
  const { emps, procs } = useMemo(() => scopeMembers(data, scope), [data, scope]);
  const bad = useMemo(() => ProblemIndex(validation.issues), [validation.issues]);
  const stats = useMemo(() => employeeStats(data, roster), [data, roster]);

  if (scope.type === "employee") {
    const e = emps[0];
    if (!e) return <p className="text-sm text-zinc-500">Pick an employee.</p>;
    return <EmployeeCalendar data={data} roster={roster} empId={e.id} bad={bad.emp} selection={selection} onSelect={onSelect} stats={stats[e.id]} procs={procs.map((p) => procLabel(ctx, p.id))} />;
  }

  const showCovCells = procs.length > 0;
  const th = "px-0 py-1 text-center text-[10px] font-medium text-zinc-500";
  return (
    <div className="flex flex-col gap-2">
      <Legend />
      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
        <table className="border-collapse text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 min-w-[200px] bg-white px-3 py-1 text-left text-[11px] font-semibold text-zinc-700">
                {scope.type === "process" ? "People on this process" : "People"}
              </th>
              {ctx.days.map((d) => {
                const hol = ctx.holidays.has(d);
                return (
                  <th key={d} title={hol ? ctx.holidayName.get(d) : prettyDate(d)} className={cx(th, "min-w-[30px]", dow(d) === 0 && "text-red-500", hol && "bg-violet-50 text-violet-700")}>
                    <div>{DOW[dow(d)][0]}</div>
                    <div className="text-[11px] text-zinc-800">{dayNum(d)}</div>
                  </th>
                );
              })}
              <th className="px-2 text-[10px] font-medium text-zinc-500">W / Off</th>
            </tr>
          </thead>
          <tbody>
            {emps.map((e) => {
              const prim = ctx.primaryOf.get(e.id) ?? [];
              const tag = isFloater(ctx, e.id) ? "Floater" : ctx.data.pods.find((p) => p.leadId === e.id) ? "Pod lead" : null;
              const st = stats[e.id];
              return (
                <tr key={e.id} className="border-t border-zinc-100">
                  <td className="sticky left-0 z-10 bg-white px-3 py-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-zinc-900">{e.name}</span>
                      {tag && <Pill tone="zinc">{tag}</Pill>}
                    </div>
                    <div className="max-w-[190px] truncate text-[10px] text-zinc-500">{prim.map((p) => procLabel(ctx, p)).join(", ") || ctx.pod.get(e.podId)?.name}</div>
                  </td>
                  {ctx.days.map((d) => {
                    const c: Cell | undefined = roster.cells[e.id]?.[d];
                    const isSel = selection?.kind === "cell" && selection.empId === e.id && selection.date === d;
                    const problem = bad.emp.has(`${e.id}|${d}`);
                    return (
                      <td key={d} className="p-0.5">
                        <button
                          onClick={() => onSelect({ kind: "cell", empId: e.id, date: d })}
                          title={c ? `${e.name}, ${prettyDate(d)}: ${STATUS_TEXT[c.status]}${c.coverFor?.length ? `, covering ${c.coverFor.map((p) => procLabel(ctx, p)).join(", ")}` : ""}${c.locked ? " (locked)" : ""}` : ""}
                          className={cx("h-6 w-full min-w-[26px] rounded-sm text-[10px] font-medium", c ? STYLE[c.status] : "bg-zinc-50", problem && "ring-2 ring-red-500", isSel && "outline outline-2 outline-zinc-900", c?.locked && "underline decoration-2")}
                        >
                          {c ? SHORT[c.status] + (c.coverFor?.length ? "+" : "") : ""}
                        </button>
                      </td>
                    );
                  })}
                  <td className="whitespace-nowrap px-2 text-center text-[11px] text-zinc-600">{st ? `${st.counts.WORK} / ${st.counts.WO}` : ""}</td>
                </tr>
              );
            })}
            {showCovCells && (
              <tr><td colSpan={ctx.days.length + 2} className="sticky left-0 bg-zinc-50 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Coverage: people available / people needed</td></tr>
            )}
            {procs.map((p) => (
              <tr key={p.id} className="border-t border-zinc-100">
                <td className="sticky left-0 z-10 bg-white px-3 py-1 font-medium text-zinc-900">{procLabel(ctx, p.id)}</td>
                {ctx.days.map((d) => {
                  const pd = validation.coverage[p.id]?.[d];
                  const isSel = selection?.kind === "cov" && selection.procId === p.id && selection.date === d;
                  if (!pd || pd.required === 0)
                    return <td key={d} className="p-0.5"><div className="h-6 rounded-sm bg-zinc-50 text-center text-[10px] leading-6 text-zinc-300">–</div></td>;
                  const short = pd.short > 0;
                  const thin = !short && pd.have === pd.required && pd.required > 1;
                  return (
                    <td key={d} className="p-0.5">
                      <button
                        onClick={() => onSelect({ kind: "cov", procId: p.id, date: d })}
                        title={`${procLabel(ctx, p.id)}, ${prettyDate(d)}: ${pd.have} of ${pd.required} needed`}
                        className={cx("h-6 w-full rounded-sm text-[10px] font-semibold", short ? "bg-red-600 text-white" : thin ? "bg-emerald-100 text-emerald-900" : "bg-emerald-50 text-emerald-800", pd.covers.length > 0 && !short && "ring-1 ring-emerald-500", isSel && "outline outline-2 outline-zinc-900")}
                      >
                        {pd.have}/{pd.required}
                      </button>
                    </td>
                  );
                })}
                <td />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function EmployeeCalendar({
  data, roster, empId, bad, selection, onSelect, stats, procs,
}: { data: AppData; roster: Roster; empId: string; bad: Set<string>; selection: Selection; onSelect: (s: Selection) => void; stats?: ReturnType<typeof employeeStats>[string]; procs: string[] }) {
  const ctx = useMemo(() => buildCtx(data, roster.month), [data, roster.month]);
  const e = ctx.emp.get(empId)!;
  const first = parseDate(ctx.days[0]);
  const lead = (first.getUTCDay() + 6) % 7; // Monday-first
  const cells: (ISODate | null)[] = [...Array(lead).fill(null), ...ctx.days];
  while (cells.length % 7) cells.push(null);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span className="font-semibold">{e.name}</span>
        <span className="text-zinc-500">{ctx.pod.get(e.podId)?.name} pod</span>
        {procs.length > 0 && <span className="text-zinc-500">Works on: {procs.join(", ")}</span>}
        {stats && <span className="text-zinc-500">Working {stats.counts.WORK} days · weekly off {stats.counts.WO} · leave {stats.counts.LEAVE + stats.counts.COMP} · covering others {stats.cover} days</span>}
      </div>
      <Legend />
      <div className="grid max-w-[900px] grid-cols-7 gap-1.5">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="text-center text-xs font-medium text-zinc-500">{d}</div>)}
        {cells.map((d, i) => {
          if (!d) return <div key={i} />;
          const c = roster.cells[empId]?.[d];
          const isSel = selection?.kind === "cell" && selection.empId === empId && selection.date === d;
          return (
            <button key={d} onClick={() => onSelect({ kind: "cell", empId, date: d })}
              className={cx("flex min-h-[64px] flex-col items-start rounded-md p-1.5 text-left", c ? STYLE[c.status] : "bg-zinc-50", bad.has(`${empId}|${d}`) && "ring-2 ring-red-500", isSel && "outline outline-2 outline-zinc-900")}>
              <span className="text-[11px] font-semibold">{dayNum(d)}</span>
              <span className="text-[11px]">{c ? (c.status === "CLOSED" ? "Closed" : STATUS_TEXT[c.status].replace("on ", "").replace("a client-closed day", "closed")) : ""}</span>
              {c?.coverFor && c.coverFor.length > 0 && <span className="text-[10px] leading-tight">+ {c.coverFor.map((p) => procLabel(ctx, p)).join(", ")}</span>}
              {ctx.holidayName.get(d) && <span className="text-[10px] leading-tight text-violet-700">{ctx.holidayName.get(d)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
