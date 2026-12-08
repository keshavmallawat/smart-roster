"use client";

import { useState } from "react";
import { useStore } from "@/lib/store";
import { CALENDAR_PRESETS, presetOf, type PresetKey } from "@/lib/roster/calendar";
import { DOW, prettyDate } from "@/lib/roster/dates";
import type { AppData, Assignment, Brand, Employee, Process } from "@/lib/roster/types";
import { Btn, Card, Field, Pill, cx, inputCls } from "@/components/ui";

const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
type Tab = "people" | "brands" | "pods" | "holidays" | "rules";

export default function SetupPage() {
  const { ready, data, configIssues } = useStore();
  const [tab, setTab] = useState<Tab>("people");
  if (!ready) return <p className="py-20 text-center text-zinc-500">Loading...</p>;
  const errs = configIssues.filter((i) => i.severity === "error");
  const tabs: { v: Tab; label: string }[] = [
    { v: "people", label: `People (${data.employees.length})` },
    { v: "brands", label: `Brands and processes (${data.brands.length}/${data.processes.length})` },
    { v: "pods", label: `Pods (${data.pods.length})` },
    { v: "holidays", label: `Holidays (${data.holidays.length})` },
    { v: "rules", label: "Company rules" },
  ];
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold">Setup</h1>
      <p className="max-w-3xl text-sm text-zinc-600">Everything the scheduler uses is data on these pages. After a change, go back to the Roster and regenerate; locked days are kept.</p>
      {configIssues.length > 0 && (
        <Card title={`Setup check (${configIssues.length})`}>
          <ul className="flex flex-col gap-1.5 text-sm">
            {configIssues.slice(0, 12).map((i) => (
              <li key={i.id} className="flex gap-2"><Pill tone={i.severity === "error" ? "red" : i.severity === "warning" ? "amber" : "zinc"}>{i.severity}</Pill><span>{i.message}{i.detail[0] ? ` ${i.detail[0]}` : ""}</span></li>
            ))}
          </ul>
          {errs.length > 0 && <p className="mt-2 text-xs text-red-700">Errors here make some requirements impossible to meet, whatever the roster does.</p>}
        </Card>
      )}
      <div className="flex flex-wrap gap-1">
        {tabs.map((t) => (
          <button key={t.v} onClick={() => setTab(t.v)} className={cx("rounded-md px-3 py-1.5 text-sm", tab === t.v ? "bg-zinc-900 text-white" : "bg-white text-zinc-700 border border-zinc-200 hover:bg-zinc-50")}>{t.label}</button>
        ))}
      </div>
      {tab === "people" && <People />}
      {tab === "brands" && <Brands />}
      {tab === "pods" && <Pods />}
      {tab === "holidays" && <Holidays />}
      {tab === "rules" && <Rules />}
    </div>
  );
}

/* ---------- people ---------- */
function People() {
  const { data, setData } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [nm, setNm] = useState("");
  const [pod, setPod] = useState(data.pods[0]?.id ?? "");
  const set = (id: string, patch: Partial<Employee>) => setData((d) => ({ ...d, employees: d.employees.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
  const remove = (e: Employee) => {
    if (data.pods.some((p) => p.leadId === e.id)) return alert(`${e.name} leads a pod. Pick another lead in Pods first.`);
    if (!confirm(`Remove ${e.name}? Their assignments and leave records go too.`)) return;
    setData((d) => ({ ...d, employees: d.employees.filter((x) => x.id !== e.id), assignments: d.assignments.filter((a) => a.employeeId !== e.id), availability: d.availability.filter((a) => a.employeeId !== e.id) }));
  };
  const add = () => {
    if (!nm.trim() || !pod) return;
    setData((d) => ({ ...d, employees: [...d.employees, { id: uid("e-"), name: nm.trim(), podId: pod, weeklyOffsPerWeek: 1, preferredOffDays: [] }] }));
    setNm("");
  };
  const sorted = [...data.employees].sort((a, b) => a.podId.localeCompare(b.podId) || a.name.localeCompare(b.name));
  return (
    <div className="flex flex-col gap-3">
      <Card title="Add a person">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Name"><input className={inputCls} value={nm} onChange={(e) => setNm(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} /></Field>
          <Field label="Pod"><select className={inputCls} value={pod} onChange={(e) => setPod(e.target.value)}>{data.pods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Btn tone="primary" onClick={add}>Add</Btn>
        </div>
      </Card>
      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
            <tr><th className="px-3 py-2">Name</th><th>Pod</th><th>Offs / week</th><th>Preferred off days</th><th>Cover capacity</th><th>Works on</th><th /></tr>
          </thead>
          <tbody>
            {sorted.map((e) => {
              const asg = data.assignments.filter((a) => a.employeeId === e.id);
              return (
                <tr key={e.id} className="border-t border-zinc-100 align-top">
                  <td className="px-3 py-2"><input className={cx(inputCls, "w-44")} value={e.name} onChange={(x) => set(e.id, { name: x.target.value })} /></td>
                  <td><select className={inputCls} value={e.podId} onChange={(x) => set(e.id, { podId: x.target.value })}>{data.pods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></td>
                  <td><input type="number" min={0} max={3} className={cx(inputCls, "w-16")} value={e.weeklyOffsPerWeek} onChange={(x) => set(e.id, { weeklyOffsPerWeek: Math.max(0, Number(x.target.value)) })} /></td>
                  <td>
                    <div className="flex gap-0.5">
                      {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                        <button key={d} title={DOW[d]} onClick={() => set(e.id, { preferredOffDays: e.preferredOffDays.includes(d) ? e.preferredOffDays.filter((x) => x !== d) : [...e.preferredOffDays, d] })}
                          className={cx("h-6 w-6 rounded text-[10px]", e.preferredOffDays.includes(d) ? "bg-amber-200 text-amber-900" : "bg-zinc-100 text-zinc-500")}>{DOW[d][0]}</button>
                      ))}
                    </div>
                  </td>
                  <td><input type="number" min={1} max={10} className={cx(inputCls, "w-16")} value={e.coverCapacity ?? 1} onChange={(x) => set(e.id, { coverCapacity: Math.max(1, Number(x.target.value)) })} /></td>
                  <td className="max-w-[320px] py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      {asg.length === 0 && <span className="text-xs text-zinc-400">nothing yet</span>}
                      {asg.slice(0, open === e.id ? 99 : 3).map((a) => {
                        const p = data.processes.find((x) => x.id === a.processId);
                        const b = data.brands.find((x) => x.id === p?.brandId);
                        return <Pill key={a.id} tone={a.kind === "primary" ? "blue" : "zinc"}>{b?.name} {p?.name}{a.kind === "primary" && a.allocation < 100 ? ` ${a.allocation}%` : ""}{a.kind === "backup" ? " (backup)" : ""}</Pill>;
                      })}
                      {asg.length > 3 && open !== e.id && <span className="text-xs text-zinc-500">+{asg.length - 3}</span>}
                      <Btn small tone="quiet" onClick={() => setOpen(open === e.id ? null : e.id)}>{open === e.id ? "Done" : "Edit"}</Btn>
                    </div>
                    {open === e.id && <AssignmentEditor empId={e.id} />}
                  </td>
                  <td className="pr-3"><Btn small tone="danger" onClick={() => remove(e)}>Remove</Btn></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AssignmentEditor({ empId }: { empId: string }) {
  const { data, setData } = useStore();
  const [pid, setPid] = useState(data.processes[0]?.id ?? "");
  const [kind, setKind] = useState<"primary" | "backup">("primary");
  const [alloc, setAlloc] = useState(100);
  const asg = data.assignments.filter((a) => a.employeeId === empId);
  const label = (id: string) => { const p = data.processes.find((x) => x.id === id); return `${data.brands.find((b) => b.id === p?.brandId)?.name} · ${p?.name}`; };
  const upd = (id: string, patch: Partial<Assignment>) => setData((d) => ({ ...d, assignments: d.assignments.map((a) => (a.id === id ? { ...a, ...patch } : a)) }));
  const total = asg.filter((a) => a.kind === "primary").reduce((s, a) => s + a.allocation, 0);
  return (
    <div className="mt-2 rounded-md border border-zinc-200 bg-zinc-50 p-2">
      <ul className="flex flex-col gap-1">
        {asg.map((a) => (
          <li key={a.id} className="flex items-center gap-2 text-xs">
            <span className="flex-1">{label(a.processId)}</span>
            <select className={inputCls} value={a.kind} onChange={(x) => upd(a.id, { kind: x.target.value as "primary" | "backup", allocation: x.target.value === "backup" ? 0 : a.allocation || 100 })}><option value="primary">primary</option><option value="backup">backup</option></select>
            {a.kind === "primary" && <input type="number" min={1} max={100} className={cx(inputCls, "w-16")} value={a.allocation} onChange={(x) => upd(a.id, { allocation: Number(x.target.value) })} />}
            <Btn small tone="danger" onClick={() => setData((d) => ({ ...d, assignments: d.assignments.filter((x) => x.id !== a.id) }))}>x</Btn>
          </li>
        ))}
      </ul>
      {total > 100 && <p className="mt-1 text-xs text-red-700">Primary allocation adds up to {total}%. It can&apos;t exceed 100%.</p>}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <select className={cx(inputCls, "max-w-[190px]")} value={pid} onChange={(x) => setPid(x.target.value)}>{data.processes.map((p) => <option key={p.id} value={p.id}>{label(p.id)}</option>)}</select>
        <select className={inputCls} value={kind} onChange={(x) => setKind(x.target.value as "primary" | "backup")}><option value="primary">primary</option><option value="backup">backup</option></select>
        {kind === "primary" && <input type="number" min={1} max={100} className={cx(inputCls, "w-16")} value={alloc} onChange={(x) => setAlloc(Number(x.target.value))} />}
        <Btn small onClick={() => {
          if (asg.some((a) => a.processId === pid)) return alert("Already assigned to that process.");
          setData((d) => ({ ...d, assignments: [...d.assignments, { id: uid("a-"), employeeId: empId, processId: pid, kind, allocation: kind === "primary" ? alloc : 0 }] }));
        }}>Add</Btn>
      </div>
    </div>
  );
}

/* ---------- brands & processes ---------- */
function Brands() {
  const { data, setData } = useStore();
  const [nm, setNm] = useState("");
  const [pod, setPod] = useState(data.pods[0]?.id ?? "");
  const addBrand = () => {
    if (!nm.trim() || !pod) return;
    const id = uid("b-");
    setData((d) => ({ ...d, brands: [...d.brands, { id, name: nm.trim(), podId: pod }], processes: [...d.processes, { id: `${id}-cs`, brandId: id, name: "CS", calendar: { ...CALENDAR_PRESETS.SUN_PH_OFF.rule }, minStaff: 1 }] }));
    setNm("");
  };
  return (
    <div className="flex flex-col gap-3">
      <Card title="Add a brand">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Brand name"><input className={inputCls} value={nm} onChange={(e) => setNm(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addBrand()} /></Field>
          <Field label="Pod"><select className={inputCls} value={pod} onChange={(e) => setPod(e.target.value)}>{data.pods.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          <Btn tone="primary" onClick={addBrand}>Add (starts with a CS process)</Btn>
        </div>
      </Card>
      {data.brands.map((b) => <BrandCard key={b.id} brand={b} />)}
    </div>
  );
}

function BrandCard({ brand }: { brand: Brand }) {
  const { data, setData } = useStore();
  const procs = data.processes.filter((p) => p.brandId === brand.id);
  const [np, setNp] = useState("");
  const staff = new Set(data.assignments.filter((a) => procs.some((p) => p.id === a.processId) && a.kind === "primary").map((a) => a.employeeId)).size;
  const delBrand = () => {
    if (!confirm(`Remove ${brand.name} and its processes?`)) return;
    const ids = new Set(procs.map((p) => p.id));
    setData((d) => ({ ...d, brands: d.brands.filter((b) => b.id !== brand.id), processes: d.processes.filter((p) => p.brandId !== brand.id), assignments: d.assignments.filter((a) => !ids.has(a.processId)) }));
  };
  return (
    <Card
      title={<span className="flex items-center gap-2">{brand.name}<Pill tone="zinc">{staff} staff</Pill></span>}
      right={<div className="flex items-center gap-2">
        <select className={inputCls} value={brand.podId} onChange={(e) => setData((d) => ({ ...d, brands: d.brands.map((b) => (b.id === brand.id ? { ...b, podId: e.target.value } : b)) }))}>{data.pods.map((p) => <option key={p.id} value={p.id}>{p.name} pod</option>)}</select>
        <Btn small tone="danger" onClick={delBrand}>Remove brand</Btn>
      </div>}
    >
      <div className="flex flex-col gap-3">
        {procs.map((p) => <ProcessRow key={p.id} proc={p} />)}
        <div className="flex gap-2">
          <input className={cx(inputCls, "w-40")} placeholder="New process, e.g. NDR" value={np} onChange={(e) => setNp(e.target.value)} />
          <Btn small onClick={() => {
            if (!np.trim()) return;
            setData((d) => ({ ...d, processes: [...d.processes, { id: uid(`${brand.id}-`), brandId: brand.id, name: np.trim(), calendar: { ...CALENDAR_PRESETS.SUN_PH_OFF.rule }, minStaff: 1 }] }));
            setNp("");
          }}>Add process</Btn>
        </div>
      </div>
    </Card>
  );
}

function ProcessRow({ proc }: { proc: Process }) {
  const { data, setData } = useStore();
  const [open, setOpen] = useState(false);
  const [dDate, setDDate] = useState("");
  const [dCount, setDCount] = useState("2");
  const set = (patch: Partial<Process>) => setData((d: AppData) => ({ ...d, processes: d.processes.map((p) => (p.id === proc.id ? { ...p, ...patch } : p)) }));
  const preset = presetOf(proc.calendar);
  const people = data.assignments.filter((a) => a.processId === proc.id);
  return (
    <div className="rounded-md border border-zinc-200 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <input className={cx(inputCls, "w-28 font-medium")} value={proc.name} onChange={(e) => set({ name: e.target.value })} />
        <select className={inputCls} value={preset} onChange={(e) => e.target.value !== "CUSTOM" && set({ calendar: { ...CALENDAR_PRESETS[e.target.value as PresetKey].rule } })}>
          {(Object.keys(CALENDAR_PRESETS) as PresetKey[]).map((k) => <option key={k} value={k}>{CALENDAR_PRESETS[k].label}</option>)}
          {preset === "CUSTOM" && <option value="CUSTOM">Custom</option>}
        </select>
        <label className="flex items-center gap-1.5 text-xs text-zinc-600">Min staff
          <input type="number" min={0} className={cx(inputCls, "w-16")} value={proc.minStaff} onChange={(e) => set({ minStaff: Math.max(0, Number(e.target.value)) })} />
        </label>
        <span className="text-xs text-zinc-500">{people.filter((a) => a.kind === "primary").length} assigned · {people.filter((a) => a.kind === "backup").length} backup</span>
        <Btn small tone="quiet" onClick={() => setOpen(!open)}>{open ? "Hide overrides" : "Weekday and date overrides"}</Btn>
        <Btn small tone="danger" className="ml-auto" onClick={() => { if (confirm(`Remove ${proc.name}?`)) setData((d) => ({ ...d, processes: d.processes.filter((p) => p.id !== proc.id), assignments: d.assignments.filter((a) => a.processId !== proc.id) })); }}>Remove</Btn>
      </div>
      {open && (
        <div className="mt-3 grid gap-4 border-t border-zinc-100 pt-3 md:grid-cols-2">
          <div>
            <p className="mb-1.5 text-xs font-semibold text-zinc-700">Minimum by weekday (blank = use the default)</p>
            <div className="flex gap-1.5">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <label key={d} className="flex flex-col items-center gap-0.5 text-[10px] text-zinc-500">{DOW[d]}
                  <input type="number" min={0} className={cx(inputCls, "w-11 px-1")} value={proc.weekdayMin?.[d] ?? ""} onChange={(e) => {
                    const m = { ...(proc.weekdayMin ?? {}) };
                    if (e.target.value === "") delete m[d]; else m[d] = Math.max(0, Number(e.target.value));
                    set({ weekdayMin: m });
                  }} />
                </label>
              ))}
            </div>
          </div>
          <div>
            <p className="mb-1.5 text-xs font-semibold text-zinc-700">Specific dates (win over weekday rules)</p>
            <ul className="mb-2 flex flex-col gap-1 text-xs">
              {Object.entries(proc.dateMin ?? {}).sort().map(([d, n]) => (
                <li key={d} className="flex items-center gap-2">{prettyDate(d)}: {n} needed <Btn small tone="quiet" onClick={() => { const m = { ...(proc.dateMin ?? {}) }; delete m[d]; set({ dateMin: m }); }}>x</Btn></li>
              ))}
            </ul>
            <div className="flex items-center gap-1.5">
              <input type="date" className={inputCls} value={dDate} onChange={(e) => setDDate(e.target.value)} />
              <input type="number" min={0} className={cx(inputCls, "w-16")} value={dCount} onChange={(e) => setDCount(e.target.value)} />
              <Btn small onClick={() => { if (dDate) { set({ dateMin: { ...(proc.dateMin ?? {}), [dDate]: Math.max(0, Number(dCount)) } }); setDDate(""); } }}>Add</Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- pods, holidays, rules ---------- */
function Pods() {
  const { data, setData } = useStore();
  const [nm, setNm] = useState("");
  return (
    <div className="flex flex-col gap-3">
      <Card title="Add a pod">
        <div className="flex items-end gap-3">
          <Field label="Pod name"><input className={inputCls} value={nm} onChange={(e) => setNm(e.target.value)} /></Field>
          <Btn tone="primary" onClick={() => {
            if (!nm.trim() || !data.employees[0]) return;
            const lead = data.employees.find((e) => !data.pods.some((p) => p.leadId === e.id)) ?? data.employees[0];
            setData((d) => ({ ...d, pods: [...d.pods, { id: uid("p-"), name: nm.trim(), leadId: lead.id }] }));
            setNm("");
          }}>Add</Btn>
        </div>
      </Card>
      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-xs text-zinc-500"><tr><th className="px-3 py-2">Pod</th><th>Pod lead</th><th>Brands</th><th>People</th></tr></thead>
          <tbody>
            {data.pods.map((p) => (
              <tr key={p.id} className="border-t border-zinc-100">
                <td className="px-3 py-2"><input className={inputCls} value={p.name} onChange={(e) => setData((d) => ({ ...d, pods: d.pods.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)) }))} /></td>
                <td><select className={inputCls} value={p.leadId} onChange={(e) => setData((d) => ({ ...d, pods: d.pods.map((x) => (x.id === p.id ? { ...x, leadId: e.target.value } : x)) }))}>{data.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></td>
                <td>{data.brands.filter((b) => b.podId === p.id).length}</td>
                <td>{data.employees.filter((e) => e.podId === p.id).length}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Holidays() {
  const { data, setData } = useStore();
  const [date, setDate] = useState("");
  const [nm, setNm] = useState("");
  return (
    <div className="flex max-w-2xl flex-col gap-3">
      <Card title="Add a public holiday">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Date"><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="Name"><input className={inputCls} value={nm} onChange={(e) => setNm(e.target.value)} /></Field>
          <Btn tone="primary" onClick={() => { if (!date || !nm.trim() || data.holidays.some((h) => h.date === date)) return; setData((d) => ({ ...d, holidays: [...d.holidays, { date, name: nm.trim() }].sort((a, b) => a.date.localeCompare(b.date)) })); setDate(""); setNm(""); }}>Add</Btn>
        </div>
      </Card>
      <Card>
        <ul className="flex flex-col gap-1.5 text-sm">
          {data.holidays.map((h) => (
            <li key={h.date} className="flex items-center justify-between"><span>{prettyDate(h.date)} · {h.name}</span><Btn small tone="quiet" onClick={() => setData((d) => ({ ...d, holidays: d.holidays.filter((x) => x.date !== h.date) }))}>Remove</Btn></li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Rules() {
  const { data, setData } = useStore();
  const s = data.settings;
  const preset = presetOf(s.defaultCalendar);
  return (
    <Card title="Company-wide rules" className="max-w-2xl">
      <div className="flex flex-col gap-4">
        <Field label="Most days in a row anyone can work" hint="A hard limit. The roster is never published if someone exceeds it.">
          <input type="number" min={3} max={14} className={cx(inputCls, "w-24")} value={s.maxConsecutiveWork} onChange={(e) => setData((d) => ({ ...d, settings: { ...d.settings, maxConsecutiveWork: Math.max(3, Number(e.target.value)) } }))} />
        </Field>
        <Field label="Working calendar for people with no process (pod leads)">
          <select className={inputCls} value={preset} onChange={(e) => e.target.value !== "CUSTOM" && setData((d) => ({ ...d, settings: { ...d.settings, defaultCalendar: { ...CALENDAR_PRESETS[e.target.value as PresetKey].rule } } }))}>
            {(Object.keys(CALENDAR_PRESETS) as PresetKey[]).map((k) => <option key={k} value={k}>{CALENDAR_PRESETS[k].label}</option>)}
            {preset === "CUSTOM" && <option value="CUSTOM">Custom</option>}
          </select>
        </Field>
      </div>
    </Card>
  );
}
