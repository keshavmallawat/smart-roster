"use client";

import type { Fix } from "@/lib/roster/suggest";
import { Btn, Pill } from "./ui";

/** Candidate fixes for one problem. Each was run through the validator before being shown. */
export function FixList({ fixes, onApply, applyLabel = "Apply" }: { fixes: Fix[]; onApply: (f: Fix) => void; applyLabel?: string }) {
  if (fixes.length === 0)
    return <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900">No safe fix found. This needs a manager decision: change someone&apos;s leave, ask someone to work an off day, or accept the gap.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {fixes.map((f) => (
        <li key={f.id} className="rounded-md border border-zinc-200 bg-zinc-50 p-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-zinc-900">{f.title}</p>
              <p className="mt-0.5 text-xs text-zinc-600">{f.why}</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {f.eval.resolves ? <Pill tone="green">Resolves it</Pill> : <Pill tone="red">Does not resolve it</Pill>}
                {f.eval.newErrors === 0 ? <Pill tone="green">No new blocking problems</Pill> : <Pill tone="red">Creates {f.eval.newErrors} new blocking</Pill>}
                {f.eval.newWarnings > 0 && <Pill tone="amber">{f.eval.newWarnings} new warning{f.eval.newWarnings > 1 ? "s" : ""}</Pill>}
                {f.kind === "CROSS_COVER" && <Pill tone="purple">Untrained cover: your call</Pill>}
              </div>
            </div>
            <Btn small tone="primary" onClick={() => onApply(f)}>{applyLabel}</Btn>
          </div>
        </li>
      ))}
    </ul>
  );
}
