"use client";

import { useMemo, useState } from "react";
import { useStore } from "@/lib/store";
import { previewAvailability, previewRuleChange, type Impact, type RuleChange } from "@/lib/roster/changes";
import { applyEdits, autoRepair, type Fix } from "@/lib/roster/suggest";
import { monthLabel, prettyDate, shiftMonth, monthDays } from "@/lib/roster/dates";
import type { AppData, Availability, Roster } from "@/lib/roster/types";
import { Btn, Card, Field, Pill, inputCls } from "@/components/ui";
import { FixList } from "@/components/FixList";
import Link from "next/link";

type Pending = { kind: "leave"; data: AppData; label: string; requestId?: string } | { kind: "rule"; data: AppData; label: string };

export default function ChangesPage() {
  const { ready, data, month, setMonth, roster, commit } = useStore();
  const days = useMemo(() => monthDays(month), [month]);
  const [empId, setEmpId] = useState("");
  const [type, setType] = useState<"LEAVE" | "COMP_OFF">("LEAVE");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [requestId, setRequestId] = useState<string | undefined>();
  const [procId, setProcId] = useState("");
  const [minStaff, setMinStaff] = useState("");
  const [ovDate, setOvDate] = useState("");
  const [ovCount, setOvCount] = useState("2");
  const [impact, setImpact] = useState<{ impact: Impact; pending: Pending } | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const employees = useMemo(() => [...data.employees].sort((a, b) => a.name.localeCompare(b.name)), [data.employees]);
  const brandName = useMemo(() => new Map(data.brands.map((b) => [b.id, b.name] as const)), [data.brands]);
  const name = (id: string) => data.employees.find((e) => e.id === id)?.name ?? id;
  const pendingReqs = data.availability.filter((a) => a.status === "pending");
  const approved = data.availability.filter((a) => a.status === "approved");

  if (!ready) return <p className="py-20 text-center text-zinc-500">Loading...</p>;

  const eId = empId || employees[0]?.id || "";
  const f = from || days[0];
  const t = to || f;
  const pId = procId || data.processes[0]?.id || "";

  function loadRequest(a: Availability) {
    const m = a.from.slice(0, 7);
    if (m !== month) setMonth(m);
    setEmpId(a.employeeId); setType(a.type); setFrom(a.from); setTo(a.to); setRequestId(a.id); setImpact(null); setDone(null);
  }
  function previewLeave() {
    if (!roster) return;
    setDone(null);
    const imp = previewAvailability(data, roster, { employeeId: eId, type, from: f, to: t });
    // the preview adds a new approved record; drop the pending request it replaces
    const cleaned: AppData = { ...imp.data, availability: imp.data.availability.filter((a) => a.id !== requestId) };
    setImpact({ impact: { ...imp, data: cleaned }, pending: { kind: "leave", data: cleaned, label: `${type === "LEAVE" ? "Leave" : "Comp-off"} for ${name(eId)}, ${prettyDate(f)}${t !== f ? ` to ${prettyDate(t)}` : ""}`, requestId } });
  }
  function previewRule() {
    if (!roster) return;
    setDone(null);
    const c: RuleChange = { processId: pId };
    if (minStaff !== "") c.minStaff = Math.max(0, Number(minStaff));
    if (ovDate) c.dateMin = { [ovDate]: Math.max(0, Number(ovCount)) };
    const imp = previewRuleChange(data, roster, c);
    const p = data.processes.find((x) => x.id === pId)!;
    const bits = [c.minStaff !== undefined ? `minimum ${c.minStaff} a day` : "", ovDate ? `${ovCount} on ${prettyDate(ovDate)}` : ""].filter(Boolean).join(", ");
    setImpact({ impact: imp, pending: { kind: "rule", data: imp.data, label: `${brandName.get(p.brandId)} ${p.name}: ${bits || "no change"}` } });
  }
  function apply(r: Roster, text: string) {
    if (!impact) return;
    commit({ data: impact.pending.data, roster: r }, text);
    setDone(text);
    setImpact(null);
    setRequestId(undefined);
  }
  const applyPlain = () => impact && apply(impact.impact.roster, `Change applied: ${impact.pending.label}. ${impact.impact.summary}`);
  const applyWithFix = (fx: Fix) => impact && apply(applyEdits(impact.impact.roster, fx.edits), `Change applied: ${impact.pending.label}. Then: ${fx.title}`);
  const applyRepair = () => {
    if (!impact) return;
    const r = autoRepair(impact.impact.data, impact.impact.roster);
    apply(r.roster, `Change applied: ${impact.pending.label}. Auto-repair made ${r.applied.length} fix${r.applied.length === 1 ? "" : "es"}; ${r.remaining.length} problem${r.remaining.length === 1 ? "" : "s"} left for a manager.`);
  };
  const reject = (a: Availability) => commit({ data: { ...data, availability: data.availability.filter((x) => x.id !== a.id) } });

  const scenarios: { label: string; sub: string; empId: string; from: string; to: string }[] = [
    { label: "Sole owner of a brand is out", sub: "Vikram, 12 to 13 Jan (his brand has nobody else)", empId: "e-vikram", from: "2027-01-12", to: "2027-01-13" },
    { label: "One of three is out", sub: "Neha, 5 to 8 Jan (can the others absorb it?)", empId: "e-neha", from: "2027-01-05", to: "2027-01-08" },
    { label: "A shared-brand teammate is out", sub: "Isha (floater), 20 to 22 Jan", empId: "e-isha", from: "2027-01-20", to: "2027-01-22" },
    { label: "The backup is out for a week", sub: "Farhan (floater), 18 to 22 Jan: a cascade", empId: "e-farhan", from: "2027-01-18", to: "2027-01-22" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-semibold">Changes after the roster is out</h1>
        <div className="ml-auto flex items-center gap-1">
          <Btn small onClick={() => { setMonth(shiftMonth(month, -1)); setImpact(null); }}>‹</Btn>
          <span className="min-w-[120px] text-center font-medium">{monthLabel(month)}</span>
          <Btn small onClick={() => { setMonth(shiftMonth(month, 1)); setImpact(null); }}>›</Btn>
        </div>
      </div>
      <p className="max-w-3xl text-sm text-zinc-600">
        Nothing here changes the roster until you approve it. Each change is tried on a copy first, so you see what breaks, who is affected and what could fix it before anything is committed.
      </p>

      {!roster ? (
        <Card><p className="text-sm">There is no roster for {monthLabel(month)}. <Link href="/" className="underline">Generate one</Link> first.</p></Card>
      ) : (
        <>
          {done && <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Done. {done} <Link href="/" className="underline">Open the roster</Link>{roster.state === "draft" ? " (it is a draft again and needs re-publishing)." : "."}</p>}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-4">
              <Card title="Try a scenario">
                <ul className="flex flex-col gap-2">
                  {scenarios.map((s) => (
                    <li key={s.label} className="flex items-center justify-between gap-3 rounded-md border border-zinc-200 px-3 py-2">
                      <div><p className="text-sm font-medium">{s.label}</p><p className="text-xs text-zinc-500">{s.sub}</p></div>
                      <Btn small onClick={() => { setMonth(s.from.slice(0, 7)); setEmpId(s.empId); setType("LEAVE"); setFrom(s.from); setTo(s.to); setRequestId(undefined); setImpact(null); setDone(null); }}>Load</Btn>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card title="Someone becomes unavailable">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Employee">
                    <select className={inputCls} value={eId} onChange={(e) => { setEmpId(e.target.value); setRequestId(undefined); }}>
                      {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Type">
                    <select className={inputCls} value={type} onChange={(e) => setType(e.target.value as "LEAVE" | "COMP_OFF")}>
                      <option value="LEAVE">Leave</option><option value="COMP_OFF">Comp-off</option>
                    </select>
                  </Field>
                  <Field label="From"><input type="date" className={inputCls} value={f} min={days[0]} max={days[days.length - 1]} onChange={(e) => { setFrom(e.target.value); if (to && to < e.target.value) setTo(e.target.value); }} /></Field>
                  <Field label="To"><input type="date" className={inputCls} value={t} min={f} max={days[days.length - 1]} onChange={(e) => setTo(e.target.value)} /></Field>
                </div>
                {requestId && <p className="mt-2 text-xs text-zinc-500">This is the pending request. Approving it replaces the pending entry.</p>}
                <div className="mt-3"><Btn tone="primary" onClick={previewLeave}>Check the impact</Btn></div>
              </Card>

              <Card title="A process rule changes">
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Process">
                    <select className={inputCls} value={pId} onChange={(e) => setProcId(e.target.value)}>
                      {data.processes.map((p) => <option key={p.id} value={p.id}>{brandName.get(p.brandId)} · {p.name}</option>)}
                    </select>
                  </Field>
                  <Field label="Minimum people on a normal day" hint="Leave blank to keep as is">
                    <input type="number" min={0} className={inputCls} value={minStaff} onChange={(e) => setMinStaff(e.target.value)} placeholder={String(data.processes.find((p) => p.id === pId)?.minStaff ?? "")} />
                  </Field>
                  <Field label="One-off date"><input type="date" className={inputCls} value={ovDate} min={days[0]} max={days[days.length - 1]} onChange={(e) => setOvDate(e.target.value)} /></Field>
                  <Field label="People needed that day"><input type="number" min={0} className={inputCls} value={ovCount} onChange={(e) => setOvCount(e.target.value)} /></Field>
                </div>
                <div className="mt-3"><Btn tone="primary" onClick={previewRule}>Check the impact</Btn></div>
              </Card>
            </div>

            <div className="flex flex-col gap-4">
              <Card title={`Pending requests (${pendingReqs.length})`}>
                {pendingReqs.length === 0 ? <p className="text-sm text-zinc-500">Nothing waiting.</p> : (
                  <ul className="flex flex-col gap-2">
                    {pendingReqs.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 rounded-md border border-zinc-200 px-3 py-2">
                        <div>
                          <p className="text-sm font-medium">{name(a.employeeId)} · {a.type === "LEAVE" ? "Leave" : "Comp-off"}</p>
                          <p className="text-xs text-zinc-500">{prettyDate(a.from)}{a.to !== a.from ? ` to ${prettyDate(a.to)}` : ""}{a.note ? ` · ${a.note}` : ""}</p>
                        </div>
                        <div className="flex gap-1.5"><Btn small onClick={() => loadRequest(a)}>Review impact</Btn><Btn small tone="danger" onClick={() => reject(a)}>Decline</Btn></div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              {impact && <ImpactView impact={impact.impact} label={impact.pending.label} onApplyPlain={applyPlain} onApplyFix={applyWithFix} onRepair={applyRepair} onCancel={() => setImpact(null)} />}
              {!impact && (
                <Card title={`Approved leave and comp-offs (${approved.length})`}>
                  <ul className="flex flex-col gap-1 text-sm">
                    {approved.sort((a, b) => a.from.localeCompare(b.from)).map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-2">
                        <span>{name(a.employeeId)} · {a.type === "LEAVE" ? "leave" : "comp-off"} · {prettyDate(a.from)}{a.to !== a.from ? ` to ${prettyDate(a.to)}` : ""}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ImpactView({ impact, label, onApplyPlain, onApplyFix, onRepair, onCancel }: {
  impact: Impact; label: string; onApplyPlain: () => void; onApplyFix: (f: Fix) => void; onRepair: () => void; onCancel: () => void;
}) {
  const newErrors = impact.introduced.filter((i) => i.severity === "error");
  const newWarn = impact.introduced.filter((i) => i.severity === "warning");
  const ok = newErrors.length === 0;
  return (
    <Card title="Impact preview" right={<Pill tone={ok ? "green" : "red"}>{ok ? "No new problems" : `${newErrors.length} new problem${newErrors.length > 1 ? "s" : ""}`}</Pill>}>
      <p className="text-sm font-medium">{label}</p>
      <p className={`mt-1 text-sm ${ok ? "text-emerald-800" : "text-red-800"}`}>{impact.summary}</p>

      {impact.affected.length > 0 && (
        <div className="mt-4">
          <p className="mb-1.5 text-xs font-semibold text-zinc-700">Processes this touches</p>
          <ul className="flex flex-col gap-1">
            {impact.affected.map((a) => (
              <li key={a.processId} className="flex items-center gap-2 text-sm">
                {a.status === "gap" ? <Pill tone="red">gap</Pill> : <Pill tone="green">covered</Pill>}
                <span>{a.label}</span>
                {a.gapDates.length > 0 && <span className="text-xs text-zinc-500">{a.gapDates.slice(0, 5).map((d) => prettyDate(d)).join(", ")}{a.gapDates.length > 5 ? ` +${a.gapDates.length - 5} more` : ""}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {newErrors.length > 0 && (
        <div className="mt-4 flex flex-col gap-4">
          <p className="text-xs font-semibold text-zinc-700">What breaks, and what could fix it</p>
          {newErrors.slice(0, 6).map((i) => (
            <div key={i.id} className="rounded-md border border-red-200 bg-red-50/40 p-3">
              <p className="text-sm text-zinc-900">{i.message}</p>
              {i.detail.length > 0 && <ul className="mt-1 list-disc pl-5 text-xs text-zinc-600">{i.detail.slice(0, 5).map((d, k) => <li key={k}>{d}</li>)}</ul>}
              <div className="mt-2"><FixList fixes={impact.fixes[i.id] ?? []} onApply={onApplyFix} applyLabel="Approve change and apply" /></div>
            </div>
          ))}
          {newErrors.length > 6 && <p className="text-xs text-zinc-500">{newErrors.length - 6} more problems are shown on the roster after you apply the change.</p>}
        </div>
      )}
      {newWarn.length > 0 && <p className="mt-3 text-xs text-amber-800">{newWarn.length} new warning{newWarn.length > 1 ? "s" : ""} (not blocking).</p>}
      {impact.resolved.length > 0 && <p className="mt-1 text-xs text-emerald-800">{impact.resolved.length} existing problem{impact.resolved.length > 1 ? "s" : ""} would be resolved.</p>}

      <div className="mt-5 flex flex-wrap gap-2 border-t border-zinc-100 pt-4">
        <Btn tone="primary" onClick={onApplyPlain}>{ok ? "Approve change" : "Approve change, keep gaps flagged"}</Btn>
        {!ok && <Btn onClick={onRepair}>Approve and auto-repair what is safe</Btn>}
        <Btn tone="quiet" onClick={onCancel}>Cancel</Btn>
      </div>
      {!ok && <p className="mt-2 text-xs text-zinc-500">If you approve without a fix, the gaps stay visible on the roster, publishing stays blocked, and nothing is hidden.</p>}
    </Card>
  );
}
