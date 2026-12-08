"use client";

import { useMemo, useState } from "react";
import { applyEdits } from "@/lib/roster/suggest";
import { buildCtx, procLabel } from "@/lib/roster/ctx";
import { prettyDate } from "@/lib/roster/dates";
import { diffIssues, validateAll, STATUS_TEXT } from "@/lib/roster/validate";
import { useStore } from "@/lib/store";
import type { Cell, ISODate, Status } from "@/lib/roster/types";
import { Btn, Pill } from "./ui";

const OPTIONS: { v: Status; label: string }[] = [
  { v: "WORK", label: "Working" },
  { v: "WO", label: "Weekly off" },
  { v: "LEAVE", label: "Leave" },
  { v: "COMP", label: "Comp-off" },
];

export function CellEditor({ empId, date, onClose }: { empId: string; date: ISODate; onClose: () => void }) {
  const { data, roster, validation, setRoster } = useStore();
  const ctx = useMemo(() => buildCtx(data, roster!.month), [data, roster]);
  const emp = ctx.emp.get(empId)!;
  const current: Cell = roster!.cells[empId]?.[date] ?? { status: "WORK" };
  const [status, setStatus] = useState<Status>(current.status);
  const [cover, setCover] = useState<string[]>(current.coverFor ?? []);
  const [lock, setLock] = useState(true);

  const candidateProcs = useMemo(() => {
    const trained = new Set(ctx.backupOf.get(empId) ?? []);
    const own = new Set(ctx.primaryOf.get(empId) ?? []);
    return data.processes
      .filter((p) => !own.has(p.id) && ((ctx.req.get(p.id)?.get(date) ?? 0) > 0))
      .map((p) => ({ id: p.id, label: procLabel(ctx, p.id), trained: trained.has(p.id), short: validation?.coverage[p.id]?.[date]?.short ?? 0 }))
      .filter((p) => p.trained || p.short > 0 || cover.includes(p.id))
      .sort((a, b) => Number(b.short > 0) - Number(a.short > 0) || Number(b.trained) - Number(a.trained) || a.label.localeCompare(b.label));
  }, [ctx, data.processes, empId, date, validation, cover]);

  const next: Cell = { status, ...(status === "WORK" && cover.length ? { coverFor: cover } : {}), ...(lock ? { locked: true } : {}) };
  const preview = useMemo(() => {
    const patched = applyEdits(roster!, [{ employeeId: empId, date, cell: next }]);
    const after = validateAll(data, patched);
    return diffIssues(validation!.issues, after.issues);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, roster, validation, empId, date, status, cover, lock]);
  const newErrors = preview.introduced.filter((i) => i.severity === "error");
  const newWarn = preview.introduced.filter((i) => i.severity === "warning");
  const changed = status !== current.status || JSON.stringify(cover) !== JSON.stringify(current.coverFor ?? []) || lock !== !!current.locked;

  function save() {
    const verb = status === current.status ? "Cover updated" : `Set to ${STATUS_TEXT[status]}`;
    setRoster(applyEdits(roster!, [{ employeeId: empId, date, cell: next }]), `${verb}: ${emp.name}, ${prettyDate(date)}`);
    onClose();
  }

  return (
    <aside className="fixed right-0 top-0 z-40 flex h-full w-[min(440px,100vw)] flex-col border-l border-zinc-200 bg-white shadow-xl">
      <header className="flex items-start justify-between border-b border-zinc-100 px-4 py-3">
        <div>
          <p className="text-sm font-semibold">{emp.name}</p>
          <p className="text-xs text-zinc-500">{prettyDate(date)} · currently {STATUS_TEXT[current.status]}{current.locked ? " (locked)" : ""}</p>
          {ctx.holidayName.get(date) && <p className="text-xs text-violet-700">Public holiday: {ctx.holidayName.get(date)}</p>}
        </div>
        <Btn small tone="quiet" onClick={onClose}>Close</Btn>
      </header>
      <div className="flex-1 overflow-y-auto px-4 py-4">
        <p className="mb-1.5 text-xs font-medium text-zinc-600">Status for this day</p>
        <div className="grid grid-cols-2 gap-2">
          {OPTIONS.map((o) => (
            <button key={o.v} onClick={() => { setStatus(o.v); if (o.v !== "WORK") setCover([]); }}
              className={`rounded-md border px-3 py-2 text-sm ${status === o.v ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white hover:bg-zinc-50"}`}>
              {o.label}
            </button>
          ))}
        </div>
        {(current.status === "PH" || current.status === "CLOSED") && (
          <p className="mt-2 text-xs text-zinc-500">This is a client-closed day for {emp.name.split(" ")[0]}. Choosing Working puts them on duty anyway; the check below will say whether anyone needs them.</p>
        )}

        {status === "WORK" && (
          <div className="mt-5">
            <p className="mb-1.5 text-xs font-medium text-zinc-600">Also covering these processes today</p>
            {candidateProcs.length === 0 ? (
              <p className="text-xs text-zinc-500">No other process needs cover from this person on this day.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {candidateProcs.map((p) => (
                  <li key={p.id}>
                    <label className="flex cursor-pointer items-center gap-2 rounded-md border border-zinc-200 px-2.5 py-1.5 text-sm hover:bg-zinc-50">
                      <input type="checkbox" checked={cover.includes(p.id)} onChange={(e) => setCover(e.target.checked ? [...cover, p.id] : cover.filter((x) => x !== p.id))} />
                      <span className="flex-1">{p.label}</span>
                      {p.short > 0 && <Pill tone="red">short by {p.short}</Pill>}
                      {!p.trained && <Pill tone="purple">not trained</Pill>}
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <label className="mt-5 flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5" checked={lock} onChange={(e) => setLock(e.target.checked)} />
          <span>Lock this day<span className="block text-xs text-zinc-500">Regenerating the roster will keep it exactly as set here.</span></span>
        </label>

        <div className="mt-6 rounded-md border border-zinc-200 p-3">
          <p className="text-xs font-semibold text-zinc-700">What this edit does</p>
          {!changed ? (
            <p className="mt-1 text-xs text-zinc-500">Nothing changed yet.</p>
          ) : newErrors.length === 0 && newWarn.length === 0 && preview.resolved.length === 0 ? (
            <p className="mt-1 text-xs text-emerald-700">No new problems and nothing resolved.</p>
          ) : (
            <div className="mt-2 flex flex-col gap-2 text-xs">
              {newErrors.length > 0 && (
                <div>
                  <Pill tone="red">{newErrors.length} new blocking problem{newErrors.length > 1 ? "s" : ""}</Pill>
                  <ul className="mt-1 list-disc pl-5 text-zinc-700">{newErrors.slice(0, 5).map((i) => <li key={i.id}>{i.message}</li>)}</ul>
                </div>
              )}
              {newWarn.length > 0 && (
                <div>
                  <Pill tone="amber">{newWarn.length} new warning{newWarn.length > 1 ? "s" : ""}</Pill>
                  <ul className="mt-1 list-disc pl-5 text-zinc-700">{newWarn.slice(0, 4).map((i) => <li key={i.id}>{i.message}</li>)}</ul>
                </div>
              )}
              {preview.resolved.length > 0 && (
                <div>
                  <Pill tone="green">{preview.resolved.length} resolved</Pill>
                  <ul className="mt-1 list-disc pl-5 text-zinc-700">{preview.resolved.slice(0, 4).map((i) => <li key={i.id}>{i.message}</li>)}</ul>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <footer className="flex items-center justify-between gap-2 border-t border-zinc-100 px-4 py-3">
        <p className="text-xs text-zinc-500">{newErrors.length > 0 ? "You can save it, but the roster cannot be published until this is fixed." : ""}</p>
        <div className="flex gap-2">
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn tone={newErrors.length ? "danger" : "primary"} disabled={!changed} onClick={save}>{newErrors.length ? "Save anyway" : "Save"}</Btn>
        </div>
      </footer>
    </aside>
  );
}
