"use client";

import { useMemo } from "react";
import { buildCtx, procLabel } from "@/lib/roster/ctx";
import { prettyDate } from "@/lib/roster/dates";
import { applyEdits, suggestFixes } from "@/lib/roster/suggest";
import { explainGap } from "@/lib/roster/validate";
import { useStore } from "@/lib/store";
import type { ISODate } from "@/lib/roster/types";
import { Btn, Pill } from "./ui";
import { FixList } from "./FixList";

export function CoverageDetail({ procId, date, onClose }: { procId: string; date: ISODate; onClose: () => void }) {
  const { data, roster, validation, setRoster } = useStore();
  const ctx = useMemo(() => buildCtx(data, roster!.month), [data, roster]);
  const lines = useMemo(() => explainGap(ctx, roster!, procId, date), [ctx, roster, procId, date]);
  const pd = validation?.coverage[procId]?.[date];
  const issue = validation?.issues.find((i) => i.processId === procId && i.date === date && (i.code === "NO_COVERAGE" || i.code === "UNDERSTAFFED"));
  const fixes = useMemo(() => (issue ? suggestFixes(data, roster!, issue, 5) : []), [issue, data, roster]);
  return (
    <aside className="fixed right-0 top-0 z-40 flex h-full w-[min(440px,100vw)] flex-col border-l border-zinc-200 bg-white shadow-xl">
      <header className="flex items-start justify-between border-b border-zinc-100 px-4 py-3">
        <div>
          <p className="text-sm font-semibold">{procLabel(ctx, procId)}</p>
          <p className="text-xs text-zinc-500">{prettyDate(date)}{ctx.holidayName.get(date) ? ` · ${ctx.holidayName.get(date)}` : ""}</p>
        </div>
        <Btn small tone="quiet" onClick={onClose}>Close</Btn>
      </header>
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {pd && (
          <div className="mb-4 flex items-center gap-2">
            {pd.short > 0 ? <Pill tone="red">Short by {pd.short}</Pill> : <Pill tone="green">Covered</Pill>}
            <span className="text-sm text-zinc-700">{pd.have} of {pd.required} needed</span>
          </div>
        )}
        <ul className="list-disc pl-5 text-sm text-zinc-800">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
        {issue && (
          <div className="mt-5">
            <p className="mb-2 text-xs font-semibold text-zinc-700">Ways to resolve it</p>
            <FixList fixes={fixes} onApply={(f) => { setRoster(applyEdits(roster!, f.edits), `Applied: ${f.title}`); onClose(); }} />
          </div>
        )}
      </div>
    </aside>
  );
}
