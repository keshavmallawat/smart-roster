import { coverageMatrix, procDay, rosterGetter, type CoverageMatrix } from "./coverage";
import { buildCtx, coverCap, maxConsec, naturalStatus, procLabel, restRequired, type Ctx } from "./ctx";
import { DOW, dow, prettyDate } from "./dates";
import type { AppData, Issue, IssueCode, ISODate, Roster, Severity, Status, Tier } from "./types";

export const STATUS_TEXT: Record<Status, string> = {
  WORK: "working",
  WO: "on weekly off",
  PH: "on public holiday",
  LEAVE: "on approved leave",
  COMP: "on comp-off",
  CLOSED: "on a client-closed day",
};

export interface Validation {
  issues: Issue[];
  errors: number;
  warnings: number;
  infos: number;
  coverage: CoverageMatrix;
}

function mk(
  code: IssueCode,
  severity: Severity,
  tier: Tier,
  message: string,
  detail: string[],
  keys: { date?: ISODate; employeeId?: string; processId?: string; brandId?: string },
  extra = ""
): Issue {
  return {
    id: `${code}|${keys.employeeId ?? ""}|${keys.processId ?? ""}|${keys.date ?? ""}${extra}`,
    code, severity, tier, message, detail, ...keys,
  };
}

const nameOf = (ctx: Ctx, id: string) => ctx.emp.get(id)?.name ?? id;

/** Who is (and isn't) available for a process on a date, in plain words. */
export function explainGap(ctx: Ctx, roster: Roster, procId: string, date: ISODate): string[] {
  const get = rosterGetter(roster);
  const lines: string[] = [];
  const pd = procDay(ctx, get, procId, date);
  lines.push(`Needs ${pd.required}, has ${pd.have}.`);
  for (const e of ctx.primaryEmps.get(procId) ?? []) {
    lines.push(`${nameOf(ctx, e)} (assigned): ${STATUS_TEXT[get(e, date)?.status ?? "WORK"]}`);
  }
  for (const e of ctx.backupEmps.get(procId) ?? []) {
    const c = get(e, date);
    const on = c?.coverFor?.length ? `, already covering ${c.coverFor.length}` : "";
    const covering = c?.coverFor?.includes(procId) ? " (covering this)" : "";
    lines.push(`${nameOf(ctx, e)} (backup): ${STATUS_TEXT[c?.status ?? "WORK"]}${on}${covering}`);
  }
  if (!(ctx.primaryEmps.get(procId)?.length)) lines.push("Nobody is assigned to this process.");
  else if (!(ctx.backupEmps.get(procId)?.length)) lines.push("No backup is trained for this process.");
  return lines;
}

export function validateConfig(data: AppData): Issue[] {
  const out: Issue[] = [];
  const podIds = new Set(data.pods.map((p) => p.id));
  const empIds = new Set(data.employees.map((e) => e.id));
  const brandIds = new Set(data.brands.map((b) => b.id));
  const procIds = new Set(data.processes.map((p) => p.id));

  for (const p of data.pods)
    if (!empIds.has(p.leadId)) out.push(mk("BROKEN_REFERENCE", "error", "mandatory", `Pod "${p.name}" has no valid pod lead.`, ["Pick an existing employee as the lead."], {}, `|pod:${p.id}`));
  for (const e of data.employees)
    if (!podIds.has(e.podId)) out.push(mk("BROKEN_REFERENCE", "error", "mandatory", `${e.name} belongs to a pod that no longer exists.`, [], { employeeId: e.id }));
  for (const b of data.brands)
    if (!podIds.has(b.podId)) out.push(mk("BROKEN_REFERENCE", "error", "mandatory", `Brand "${b.name}" belongs to a pod that no longer exists.`, [], { brandId: b.id }));
  for (const p of data.processes)
    if (!brandIds.has(p.brandId)) out.push(mk("BROKEN_REFERENCE", "error", "mandatory", `Process "${p.name}" belongs to a brand that no longer exists.`, [], { processId: p.id }));
  for (const a of data.assignments)
    if (!empIds.has(a.employeeId) || !procIds.has(a.processId))
      out.push(mk("BROKEN_REFERENCE", "error", "mandatory", "An assignment points at a missing employee or process.", [], {}, `|asg:${a.id}`));

  // allocation
  const alloc = new Map<string, number>();
  for (const a of data.assignments) if (a.kind === "primary") alloc.set(a.employeeId, (alloc.get(a.employeeId) ?? 0) + a.allocation);
  for (const [id, total] of alloc) {
    if (total > 100) {
      const e = data.employees.find((x) => x.id === id);
      out.push(mk("OVERALLOCATED", "error", "mandatory", `${e?.name ?? id} is allocated ${total}% across processes.`, ["Allocations on primary assignments must add up to 100% or less."], { employeeId: id }));
    }
  }

  // per process staffing
  for (const p of data.processes) {
    const prim = data.assignments.filter((a) => a.processId === p.id && a.kind === "primary").length;
    const back = data.assignments.filter((a) => a.processId === p.id && a.kind === "backup").length;
    const label = `${data.brands.find((b) => b.id === p.brandId)?.name ?? p.brandId} · ${p.name}`;
    if (prim === 0) {
      out.push(mk("NO_PRIMARY_STAFF", "error", "mandatory", `${label} has nobody assigned.`, ["Assign at least one employee as primary."], { processId: p.id, brandId: p.brandId }));
      continue;
    }
    const peak = Math.max(p.minStaff, ...Object.values(p.weekdayMin ?? {}), ...Object.values(p.dateMin ?? {}));
    if (prim + back < peak)
      out.push(mk("IMPOSSIBLE_REQUIREMENT", "error", "mandatory", `${label} can require ${peak} people but only ${prim + back} are assigned or trained.`, ["Add staff or backups, or lower the minimum."], { processId: p.id, brandId: p.brandId }));
    else if (prim <= p.minStaff && back === 0) {
      const sevenDay = p.calendar.closedWeekdays.length === 0;
      out.push(mk("SINGLE_POINT_OF_FAILURE", sevenDay ? "warning" : "info", "mandatory",
        sevenDay
          ? `${label} runs seven days a week with no spare person. A weekly off is impossible without a backup.`
          : `${label} has no spare person. Any leave will leave a gap.`,
        ["Train a backup (a floater from the pod) to absorb weekly offs and leaves."], { processId: p.id, brandId: p.brandId }));
    }
  }
  return out;
}

export function validateRoster(data: AppData, roster: Roster): Validation {
  const ctx = buildCtx(data, roster.month);
  const get = rosterGetter(roster);
  const issues: Issue[] = [];
  const coverage = coverageMatrix(ctx, roster);

  for (const e of data.employees) {
    const row = roster.cells[e.id];
    if (!row) {
      issues.push(mk("BROKEN_REFERENCE", "error", "mandatory", `${e.name} is not in this roster.`, ["Regenerate the roster or add the person."], { employeeId: e.id }, "|missing"));
      continue;
    }
    const fx = ctx.fixed.get(e.id);
    const cap = coverCap(ctx, e.id);
    const prefDays = e.preferredOffDays;
    let prefWO = 0;
    let prefMiss = 0;
    let phWorked = 0;
    let comps = 0;

    for (const d of ctx.days) {
      const c = row[d];
      if (!c) {
        issues.push(mk("BROKEN_REFERENCE", "error", "mandatory", `${e.name} has no entry for ${prettyDate(d)}.`, [], { employeeId: e.id, date: d }, "|nocell"));
        continue;
      }
      const need = fx?.get(d);
      if (need && c.status !== need)
        issues.push(mk("AVAILABILITY_CONFLICT", "error", "mandatory",
          `${e.name} is rostered as ${c.status === "WORK" ? "working" : c.status} on ${prettyDate(d)} but has approved ${need === "LEAVE" ? "leave" : "comp-off"}.`,
          ["Approved leave and comp-offs cannot be overridden."], { employeeId: e.id, date: d }));
      if (c.coverFor?.length) {
        if (c.status !== "WORK")
          issues.push(mk("COVER_NOT_WORKING", "error", "mandatory", `${e.name} is set to cover on ${prettyDate(d)} but is not working that day.`, [], { employeeId: e.id, date: d }));
        if (c.coverFor.length > cap)
          issues.push(mk("COVER_OVERLOAD", "error", "mandatory", `${e.name} is covering ${c.coverFor.length} processes on ${prettyDate(d)}; the limit is ${cap}.`,
            c.coverFor.map((p) => procLabel(ctx, p)), { employeeId: e.id, date: d }));
        for (const pid of c.coverFor) {
          const trained = (ctx.primaryOf.get(e.id) ?? []).includes(pid) || (ctx.backupOf.get(e.id) ?? []).includes(pid);
          if (!trained)
            issues.push(mk("UNTRAINED_COVER", "warning", "preference", `${e.name} covers ${procLabel(ctx, pid)} on ${prettyDate(d)} without being trained for it.`,
              ["Allowed, but confirm they can handle the process."], { employeeId: e.id, date: d, processId: pid }));
        }
      }
      if (c.status === "WORK" && !c.coverFor?.length && naturalStatus(ctx, e.id, d) !== "WORK")
        issues.push(mk("IDLE_WORK", "warning", "preference", `${e.name} is working on ${prettyDate(d)} when none of their processes operate.`, ["Consider making this a day off."], { employeeId: e.id, date: d }));
      if (c.status === "WO") {
        prefWO++;
        if (prefDays.length && !prefDays.includes(dow(d))) prefMiss++;
      }
      if (c.status === "WORK" && ctx.holidays.has(d)) phWorked++;
      if (c.status === "COMP") comps++;
    }

    // weekly rest + consecutive days
    for (const w of ctx.weeks) {
      const rest = w.days.filter((d) => row[d] && row[d].status !== "WORK").length;
      const req = restRequired(e, w.days.length);
      if (rest < req) {
        const reasons: string[] = [];
        for (const d of w.days) {
          if (row[d]?.status !== "WORK") continue;
          const blockers = (ctx.primaryOf.get(e.id) ?? []).filter((pid) => {
            const pd = procDay(ctx, get, pid, d);
            return pd.required > 0 && pd.have - 1 < pd.required;
          });
          if (blockers.length) reasons.push(`${prettyDate(d)}: ${blockers.map((p) => procLabel(ctx, p)).join(", ")} would be left short`);
        }
        issues.push(mk("WEEKLY_OFF_SHORTFALL", "error", "mandatory",
          `${e.name} has no weekly off in the week of ${prettyDate(w.days[0])}.`,
          reasons.length ? reasons.slice(0, 4) : ["No rest day is rostered this week."], { employeeId: e.id, date: w.days[0] }));
      }
    }
    const lim = maxConsec(ctx, e.id);
    let run = 0;
    let runStart = "";
    for (let i = 0; i <= ctx.days.length; i++) {
      const d = ctx.days[i];
      if (d && row[d]?.status === "WORK") {
        if (run === 0) runStart = d;
        run++;
      } else {
        if (run > lim)
          issues.push(mk("MAX_CONSECUTIVE", "error", "mandatory", `${e.name} works ${run} days in a row from ${prettyDate(runStart)} (limit ${lim}).`,
            ["Add a weekly off inside this stretch."], { employeeId: e.id, date: runStart }));
        run = 0;
      }
    }

    if (prefDays.length && prefMiss > 0)
      issues.push(mk("PREFERENCE_MISSED", "warning", "preference",
        `${e.name}: ${prefMiss} of ${prefWO} weekly offs are not on a preferred day (${prefDays.map((x) => DOW[x]).join("/")}).`,
        ["Preferences give way to required coverage."], { employeeId: e.id }));
    if (phWorked > comps)
      issues.push(mk("COMP_OFF_OWED", "info", "preference", `${e.name} worked ${phWorked} public holiday${phWorked > 1 ? "s" : ""}; ${comps} comp-off${comps === 1 ? "" : "s"} approved this month.`,
        ["Comp-offs can be granted in a later month."], { employeeId: e.id }));
  }

  // coverage
  for (const p of data.processes) {
    for (const d of ctx.days) {
      const pd = coverage[p.id][d];
      if (pd.required > 0 && pd.have < pd.required) {
        issues.push(mk(pd.have === 0 ? "NO_COVERAGE" : "UNDERSTAFFED", "error", "mandatory",
          pd.have === 0
            ? `${procLabel(ctx, p.id)} has nobody on ${prettyDate(d)} (needs ${pd.required}).`
            : `${procLabel(ctx, p.id)} has ${pd.have} of ${pd.required} people on ${prettyDate(d)}.`,
          explainGap(ctx, roster, p.id, d), { processId: p.id, brandId: p.brandId, date: d }));
      }
    }
  }

  issues.sort((a, b) => sevRank(a.severity) - sevRank(b.severity) || (a.date ?? "").localeCompare(b.date ?? "") || a.id.localeCompare(b.id));
  return tally(issues, coverage);
}

function sevRank(s: Severity) {
  return s === "error" ? 0 : s === "warning" ? 1 : 2;
}

function tally(issues: Issue[], coverage: CoverageMatrix): Validation {
  return {
    issues,
    errors: issues.filter((i) => i.severity === "error").length,
    warnings: issues.filter((i) => i.severity === "warning").length,
    infos: issues.filter((i) => i.severity === "info").length,
    coverage,
  };
}

/** Everything that decides whether a roster can be published. */
export function validateAll(data: AppData, roster: Roster): Validation {
  const v = validateRoster(data, roster);
  const cfg = validateConfig(data);
  const issues = [...cfg, ...v.issues].sort((a, b) => sevRank(a.severity) - sevRank(b.severity) || (a.date ?? "").localeCompare(b.date ?? "") || a.id.localeCompare(b.id));
  return tally(issues, v.coverage);
}

export const blockingIssues = (v: Validation) => v.issues.filter((i) => i.severity === "error");

export function diffIssues(before: Issue[], after: Issue[]): { introduced: Issue[]; resolved: Issue[] } {
  const b = new Set(before.map((i) => i.id));
  const a = new Set(after.map((i) => i.id));
  return {
    introduced: after.filter((i) => !b.has(i.id)),
    resolved: before.filter((i) => !a.has(i.id)),
  };
}
