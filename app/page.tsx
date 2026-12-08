"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { autoCover } from "@/lib/roster/generate";
import { autoRepair } from "@/lib/roster/suggest";
import { coverageSummary } from "@/lib/roster/stats";
import { rosterToCsv } from "@/lib/roster/exporting";
import { monthLabel, shiftMonth } from "@/lib/roster/dates";
import { blockingIssues } from "@/lib/roster/validate";
import type { Scope, ScopeType } from "@/lib/roster/scope";
import type { Issue } from "@/lib/roster/types";
import { RosterGrid, type Selection } from "@/components/RosterGrid";
import { IssuesPanel } from "@/components/IssuesPanel";
import { CellEditor } from "@/components/CellEditor";
import { CoverageDetail } from "@/components/CoverageDetail";
import { Btn, Card, Pill, inputCls } from "@/components/ui";

const VIEWS: { v: ScopeType; label: string }[] = [
  { v: "company", label: "Company" },
  { v: "pod", label: "Pod" },
  { v: "brand", label: "Brand" },
  { v: "process", label: "Process" },
  { v: "employee", label: "Employee" },
];

export default function RosterPage() {
  const { ready, data, month, setMonth, roster, validation, stale, generate, setRoster } = useStore();
  const [view, setView] = useState<ScopeType>("company");
  const [pick, setPick] = useState<Record<string, string>>({});
  const [sel, setSel] = useState<Selection>(null);
  const [note, setNote] = useState<string | null>(null);

  const options = useMemo(() => {
    const brandName = new Map(data.brands.map((b) => [b.id, b.name] as const));
    return {
      pod: data.pods.map((p) => ({ id: p.id, label: `${p.name} pod` })),
      brand: data.brands.map((b) => ({ id: b.id, label: b.name })),
      process: data.processes.map((p) => ({ id: p.id, label: `${brandName.get(p.brandId)} · ${p.name}` })),
      employee: [...data.employees].sort((a, b) => a.name.localeCompare(b.name)).map((e) => ({ id: e.id, label: e.name })),
    } as Record<string, { id: string; label: string }[]>;
  }, [data]);

  if (!ready) return <p className="py-20 text-center text-zinc-500">Loading...</p>;

  const scope: Scope = view === "company" ? { type: "company", id: "" } : { type: view, id: pick[view] ?? options[view][0]?.id ?? "" };
  const errors = validation ? blockingIssues(validation) : [];
  const cov = validation ? coverageSummary(validation.coverage) : null;

  const scopedIssues = (): Issue[] => {
    if (!validation) return [];
    if (view === "company") return validation.issues;
    const procIds = new Set<string>();
    const empIds = new Set<string>();
    if (view === "process") procIds.add(scope.id);
    if (view === "brand") data.processes.filter((p) => p.brandId === scope.id).forEach((p) => procIds.add(p.id));
    if (view === "pod") {
      const bs = new Set(data.brands.filter((b) => b.podId === scope.id).map((b) => b.id));
      data.processes.filter((p) => bs.has(p.brandId)).forEach((p) => procIds.add(p.id));
      data.employees.filter((e) => e.podId === scope.id).forEach((e) => empIds.add(e.id));
    }
    if (view === "employee") empIds.add(scope.id);
    if (view === "brand" || view === "process") data.assignments.filter((a) => procIds.has(a.processId)).forEach((a) => empIds.add(a.employeeId));
    return validation.issues.filter((i) => (i.processId && procIds.has(i.processId)) || (i.employeeId && empIds.has(i.employeeId)) || (i.brandId && view === "brand" && i.brandId === scope.id));
  };

  function focusIssue(i: Issue) {
    if (!i.date) return;
    if (i.employeeId) setSel({ kind: "cell", empId: i.employeeId, date: i.date });
    else if (i.processId) setSel({ kind: "cov", procId: i.processId, date: i.date });
  }

  function publish() {
    if (!roster || errors.length) return;
    const now = new Date().toISOString();
    setRoster({ ...roster, state: "published", publishedAt: now, log: [...(roster.log ?? []), { at: now, text: "Published." }] });
  }

  function download() {
    if (!roster) return;
    const blob = new Blob([rosterToCsv(data, roster)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `roster-${roster.month}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <Btn small onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month">‹</Btn>
          <span className="min-w-[130px] text-center text-base font-semibold">{monthLabel(month)}</span>
          <Btn small onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month">›</Btn>
        </div>
        {roster && <Pill tone={roster.state === "published" ? "green" : "amber"}>{roster.state === "published" ? "Published" : "Draft"}</Pill>}
        <div className="ml-auto flex flex-wrap gap-2">
          <Btn tone={roster ? "default" : "primary"} onClick={() => {
            if (roster && !confirm("Regenerate this month? Cells you locked are kept; everything else is rebuilt.")) return;
            const r = generate();
            setNote(r.unplaced > 0 ? `${r.unplaced} weekly off${r.unplaced > 1 ? "s" : ""} could not be placed without leaving a process short. They are listed below.` : null);
          }}>{roster ? "Regenerate" : "Generate roster"}</Btn>
          {roster && (
            <>
              <Btn onClick={() => { const r = autoCover(data, roster); setRoster(r.roster, `Auto-cover added ${r.added} cover assignment${r.added === 1 ? "" : "s"}.`); setNote(`Auto-cover added ${r.added} cover assignment${r.added === 1 ? "" : "s"}.`); }}>Auto-fill gaps with backups</Btn>
              <Btn onClick={() => {
                const r = autoRepair(data, roster);
                setRoster(r.roster, `Auto-repair applied ${r.applied.length} fix${r.applied.length === 1 ? "" : "es"}; ${r.remaining.length} problem${r.remaining.length === 1 ? "" : "s"} left for a manager.`);
                setNote(`Auto-repair applied ${r.applied.length} safe fix${r.applied.length === 1 ? "" : "es"}. ${r.remaining.length} blocking problem${r.remaining.length === 1 ? "" : "s"} still need a person to decide.`);
              }} disabled={errors.length === 0}>Auto-repair safe fixes</Btn>
              <Btn onClick={download}>Export CSV</Btn>
              <Btn tone="primary" disabled={errors.length > 0 || stale || roster.state === "published"} onClick={publish}
                title={errors.length ? `${errors.length} blocking problems must be fixed first` : stale ? "Setup changed, regenerate first" : ""}>
                {roster.state === "published" ? "Published" : "Publish"}
              </Btn>
            </>
          )}
        </div>
      </div>

      {note && <p className="rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900">{note}</p>}
      {stale && roster && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Setup (people, brands, processes, rules or leave) changed after this roster was built, so it may not match. Regenerate to bring it up to date. Locked cells are kept.
        </p>
      )}

      {!roster ? (
        <Card><p className="text-sm text-zinc-700">No roster for {monthLabel(month)} yet. Generate one from the current setup.</p></Card>
      ) : validation && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Coverage met" value={cov ? `${cov.pct}%` : "-"} sub={cov ? `${cov.met} of ${cov.required} process-days` : ""} tone={cov && cov.met === cov.required ? "green" : "red"} />
            <Stat label="Blocking problems" value={String(validation.errors)} sub={validation.errors ? "publishing is blocked" : "safe to publish"} tone={validation.errors ? "red" : "green"} />
            <Stat label="Warnings" value={String(validation.warnings)} sub="preferences and soft rules" tone={validation.warnings ? "amber" : "green"} />
            <Stat label="People / processes" value={`${data.employees.length} / ${data.processes.length}`} sub={`${data.brands.length} brands · ${data.pods.length} pods`} tone="zinc" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-md border border-zinc-300 bg-white p-0.5">
              {VIEWS.map((v) => (
                <button key={v.v} onClick={() => { setView(v.v); setSel(null); }} className={`rounded px-3 py-1 text-sm ${view === v.v ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100"}`}>{v.label}</button>
              ))}
            </div>
            {view !== "company" && (
              <select className={inputCls} value={scope.id} onChange={(e) => { setPick({ ...pick, [view]: e.target.value }); setSel(null); }}>
                {options[view].map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            )}
            <span className="text-xs text-zinc-500">Click any day to edit it. Click a coverage number to see who is covering.</span>
          </div>

          <RosterGrid data={data} roster={roster} validation={validation} scope={scope} selection={sel} onSelect={setSel} />

          <IssuesPanel issues={scopedIssues()} onFocus={focusIssue} />

          {roster.log && roster.log.length > 0 && (
            <Card title="Change log">
              <ul className="flex flex-col gap-1 text-xs text-zinc-700">
                {[...roster.log].reverse().slice(0, 15).map((l, i) => (
                  <li key={i}><span className="text-zinc-400">{new Date(l.at).toLocaleString()}</span> · {l.text}</li>
                ))}
              </ul>
            </Card>
          )}
        </>
      )}

      {roster && sel?.kind === "cell" && <CellEditor key={`${sel.empId}|${sel.date}`} empId={sel.empId} date={sel.date} onClose={() => setSel(null)} />}
      {roster && sel?.kind === "cov" && <CoverageDetail key={`${sel.procId}|${sel.date}`} procId={sel.procId} date={sel.date} onClose={() => setSel(null)} />}
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: "green" | "red" | "amber" | "zinc" }) {
  const c = { green: "text-emerald-700", red: "text-red-700", amber: "text-amber-700", zinc: "text-zinc-900" }[tone];
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-4 py-3">
      <p className="text-xs text-zinc-500">{label}</p>
      <p className={`text-2xl font-semibold ${c}`}>{value}</p>
      <p className="text-xs text-zinc-500">{sub}</p>
    </div>
  );
}
