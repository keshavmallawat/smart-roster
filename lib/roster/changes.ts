import { buildCtx, procLabel } from "./ctx";
import { rangeDays, prettyDate } from "./dates";
import { suggestFixes, type Fix } from "./suggest";
import { diffIssues, validateAll, type Validation } from "./validate";
import type { AppData, Issue, Process, Roster } from "./types";

export interface AvailabilityChange {
  employeeId: string;
  type: "LEAVE" | "COMP_OFF";
  from: string;
  to: string;
  note?: string;
}
export interface RuleChange {
  processId: string;
  minStaff?: number;
  dateMin?: Record<string, number>;
  weekdayMin?: Record<number, number>;
}

export interface AffectedProcess {
  processId: string;
  label: string;
  status: "ok" | "gap";
  gapDates: string[];
}
export interface Impact {
  data: AppData;
  roster: Roster;
  before: Validation;
  after: Validation;
  introduced: Issue[];
  resolved: Issue[];
  affected: AffectedProcess[];
  /** suggested resolutions for each new coverage / rest problem */
  fixes: Record<string, Fix[]>;
  summary: string;
}

/** Records approved leave / comp-off and updates the roster cells it touches.
 *  Existing cover duties of that person on those days are dropped. */
export function applyAvailability(data: AppData, roster: Roster, c: AvailabilityChange, status: "approved" | "pending" = "approved"): { data: AppData; roster: Roster } {
  const id = `v${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const next: AppData = { ...data, availability: [...data.availability, { id, employeeId: c.employeeId, type: c.type, from: c.from, to: c.to, status, note: c.note }] };
  const r: Roster = { ...roster, cells: { ...roster.cells, [c.employeeId]: { ...roster.cells[c.employeeId] } } };
  if (status === "approved") {
    for (const d of rangeDays(c.from, c.to)) {
      if (!r.cells[c.employeeId]?.[d]) continue;
      r.cells[c.employeeId][d] = { status: c.type === "LEAVE" ? "LEAVE" : "COMP" };
    }
  }
  return { data: next, roster: r };
}

export function applyRuleChange(data: AppData, c: RuleChange): AppData {
  return {
    ...data,
    processes: data.processes.map((p): Process =>
      p.id !== c.processId ? p : {
        ...p,
        minStaff: c.minStaff ?? p.minStaff,
        dateMin: c.dateMin ? { ...p.dateMin, ...c.dateMin } : p.dateMin,
        weekdayMin: c.weekdayMin ? { ...p.weekdayMin, ...c.weekdayMin } : p.weekdayMin,
      }),
  };
}

/** What would break, who is affected and how to fix it, before anything is committed. */
export function assessImpact(before: { data: AppData; roster: Roster }, after: { data: AppData; roster: Roster }, focusProcs: string[] = []): Impact {
  const vb = validateAll(before.data, before.roster);
  const va = validateAll(after.data, after.roster);
  const { introduced, resolved } = diffIssues(vb.issues, va.issues);
  const ctx = buildCtx(after.data, after.roster.month);

  const procSet = new Set<string>(focusProcs);
  for (const i of introduced) if (i.processId) procSet.add(i.processId);
  const affected: AffectedProcess[] = [...procSet].map((pid) => {
    const gaps = va.issues.filter((i) => i.processId === pid && (i.code === "NO_COVERAGE" || i.code === "UNDERSTAFFED"));
    return { processId: pid, label: procLabel(ctx, pid), status: (gaps.length ? "gap" : "ok") as "ok" | "gap", gapDates: gaps.map((g) => g.date!).filter(Boolean) };
  }).sort((a, b) => Number(b.status === "gap") - Number(a.status === "gap") || a.label.localeCompare(b.label));

  const fixes: Record<string, Fix[]> = {};
  for (const i of introduced.filter((x) => x.severity === "error")) fixes[i.id] = suggestFixes(after.data, after.roster, i, 4);

  const errs = introduced.filter((i) => i.severity === "error");
  const gapProcs = new Set(errs.filter((e) => e.processId).map((e) => e.processId));
  const summary = errs.length === 0
    ? "No new problems. Remaining staff can absorb this."
    : `${errs.length} new problem${errs.length > 1 ? "s" : ""} across ${gapProcs.size || 1} process${gapProcs.size === 1 ? "" : "es"}${errs[0].date ? `, first on ${prettyDate(errs[0].date)}` : ""}.`;
  return { data: after.data, roster: after.roster, before: vb, after: va, introduced, resolved, affected, fixes, summary };
}

export function previewAvailability(data: AppData, roster: Roster, c: AvailabilityChange): Impact {
  const after = applyAvailability(data, roster, c, "approved");
  const ctx = buildCtx(data, roster.month);
  const procs = [...(ctx.primaryOf.get(c.employeeId) ?? []), ...(ctx.backupOf.get(c.employeeId) ?? [])];
  return assessImpact({ data, roster }, after, procs);
}

export function previewRuleChange(data: AppData, roster: Roster, c: RuleChange): Impact {
  return assessImpact({ data, roster }, { data: applyRuleChange(data, c), roster }, [c.processId]);
}
