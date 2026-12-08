import { planDay, rosterGetter } from "./coverage";
import { buildCtx, isFloater, naturalStatus, procLabel, type Ctx } from "./ctx";
import { prettyDate } from "./dates";
import { diffIssues, validateRoster } from "./validate";
import type { AppData, Cell, CellEdit, ISODate, Issue, Roster } from "./types";

export interface FixEvaluation {
  resolves: boolean; // the issue this fix targets is gone
  newErrors: number; // mandatory problems the fix would create
  newWarnings: number;
  errorsAfter: number;
}
export interface Fix {
  id: string;
  kind: "COVER" | "RECALL_SWAP" | "CROSS_COVER" | "TAKE_OFF" | "RESTORE" | "CLEAR_COVER" | "MAKE_OFF";
  title: string;
  why: string;
  edits: CellEdit[];
  eval: FixEvaluation;
}

export function applyEdits(roster: Roster, edits: CellEdit[]): Roster {
  const next: Roster = { ...roster, cells: { ...roster.cells } };
  for (const e of edits) {
    next.cells[e.employeeId] = { ...next.cells[e.employeeId], [e.date]: e.cell };
  }
  return next;
}

const KIND_RANK: Record<Fix["kind"], number> = {
  COVER: 0, RESTORE: 0, TAKE_OFF: 1, RECALL_SWAP: 2, MAKE_OFF: 2, CLEAR_COVER: 3, CROSS_COVER: 4,
};

type Draft = Omit<Fix, "eval" | "id">;

function evaluate(data: AppData, roster: Roster, baseIssues: Issue[], issue: Issue, d: Draft): Fix {
  const after = validateRoster(data, applyEdits(roster, d.edits));
  const { introduced } = diffIssues(baseIssues, after.issues);
  return {
    ...d,
    id: `${d.kind}|${d.edits.map((e) => `${e.employeeId}@${e.date}=${e.cell.status}${e.cell.coverFor?.join("+") ?? ""}`).join(",")}`,
    eval: {
      resolves: !after.issues.some((i) => i.id === issue.id),
      newErrors: introduced.filter((i) => i.severity === "error").length,
      newWarnings: introduced.filter((i) => i.severity === "warning").length,
      errorsAfter: after.errors,
    },
  };
}

function rank(a: Fix, b: Fix): number {
  return (
    Number(b.eval.resolves) - Number(a.eval.resolves) ||
    a.eval.newErrors - b.eval.newErrors ||
    a.eval.newWarnings - b.eval.newWarnings ||
    KIND_RANK[a.kind] - KIND_RANK[b.kind] ||
    a.title.localeCompare(b.title)
  );
}

const name = (ctx: Ctx, id: string) => ctx.emp.get(id)?.name ?? id;
const cellOf = (r: Roster, e: string, d: ISODate): Cell | undefined => r.cells[e]?.[d];

/** Concrete ways to resolve one issue, each checked by running the validator on the
 *  patched roster. The manager picks; nothing is applied silently. */
export function suggestFixes(data: AppData, roster: Roster, issue: Issue, limit = 5): Fix[] {
  const ctx = buildCtx(data, roster.month);
  const base = validateRoster(data, roster).issues;
  const drafts: Draft[] = [];
  const date = issue.date;

  if ((issue.code === "NO_COVERAGE" || issue.code === "UNDERSTAFFED") && issue.processId && date) {
    const pid = issue.processId;
    const pod = ctx.brand.get(ctx.proc.get(pid)!.brandId)?.podId;
    const prim = new Set(ctx.primaryEmps.get(pid) ?? []);

    // 1) a trained backup who is working that day
    for (const e of ctx.backupEmps.get(pid) ?? []) {
      const c = cellOf(roster, e, date);
      if (c?.status !== "WORK" || c.coverFor?.includes(pid)) continue;
      drafts.push({
        kind: "COVER",
        title: `Put ${name(ctx, e)} on cover for ${procLabel(ctx, pid)}`,
        why: `${name(ctx, e)} is a trained backup and is working on ${prettyDate(date)}${c.coverFor?.length ? ` (already covering ${c.coverFor.length})` : ""}.`,
        edits: [{ employeeId: e, date, cell: { ...c, coverFor: [...(c.coverFor ?? []), pid] } }],
      });
    }

    // 2) recall someone from a weekly off and move that off to another day that week
    const week = ctx.weeks.find((w) => w.days.includes(date))!;
    for (const e of [...prim, ...(ctx.backupEmps.get(pid) ?? [])]) {
      const c = cellOf(roster, e, date);
      if (c?.status !== "WO" || c.locked) continue;
      const options: Fix[] = [];
      for (const d2 of week.days) {
        const c2 = cellOf(roster, e, d2);
        if (d2 === date || c2?.status !== "WORK" || c2.locked) continue;
        options.push(
          evaluate(data, roster, base, issue, {
            kind: "RECALL_SWAP",
            title: `Ask ${name(ctx, e)} to work ${prettyDate(date)} and take the off on ${prettyDate(d2)}`,
            why: `${name(ctx, e)} is on a weekly off that day. Moving it keeps their rest for the week.`,
            edits: [
              { employeeId: e, date, cell: { status: "WORK" } },
              { employeeId: e, date: d2, cell: { status: "WO" } },
            ],
          })
        );
      }
      options.sort(rank);
      if (options[0]) drafts.push(stripEval(options[0]));
    }

    // 3) someone who is not trained for it: floaters first (any pod), then the process's pod.
    //    Allowed but flagged as a warning, because the manager must confirm they can handle it.
    const trained = new Set([...prim, ...(ctx.backupEmps.get(pid) ?? [])]);
    const leads = new Set(ctx.data.pods.map((p) => p.leadId));
    const pool = data.employees
      .filter((emp) => !trained.has(emp.id) && !leads.has(emp.id))
      .filter((emp) => {
        const c = cellOf(roster, emp.id, date);
        return c?.status === "WORK" && !(c.coverFor?.length);
      })
      .map((emp) => ({ emp, floater: isFloater(ctx, emp.id), samePod: emp.podId === pod }))
      .filter((x) => x.floater || x.samePod)
      .sort((a, b) => Number(b.floater) - Number(a.floater) || Number(b.samePod) - Number(a.samePod) || a.emp.name.localeCompare(b.emp.name))
      .slice(0, 3);
    for (const { emp, floater } of pool) {
      const c = cellOf(roster, emp.id, date)!;
      drafts.push({
        kind: "CROSS_COVER",
        title: `Borrow ${emp.name} (${floater ? "floater, " : ""}${ctx.pod.get(emp.podId)?.name ?? "other pod"}) for ${procLabel(ctx, pid)}`,
        why: `${emp.name} is working that day but is not trained for this process. Confirm they can handle it.`,
        edits: [{ employeeId: emp.id, date, cell: { ...c, coverFor: [pid] } }],
      });
    }
  }

  if ((issue.code === "WEEKLY_OFF_SHORTFALL" || issue.code === "MAX_CONSECUTIVE") && issue.employeeId && date) {
    const e = issue.employeeId;
    let window: ISODate[];
    if (issue.code === "WEEKLY_OFF_SHORTFALL") window = ctx.weeks.find((w) => w.days[0] === date)?.days ?? [];
    else {
      const start = ctx.days.indexOf(date);
      window = [];
      for (let i = start; i < ctx.days.length && cellOf(roster, e, ctx.days[i])?.status === "WORK"; i++) window.push(ctx.days[i]);
    }
    for (const d of window) {
      const c = cellOf(roster, e, d);
      if (c?.status !== "WORK" || c.locked) continue;
      const patched = applyEdits(roster, [{ employeeId: e, date: d, cell: { status: "WO" } }]);
      const plan = planDay(ctx, rosterGetter(patched), d);
      const edits: CellEdit[] = [{ employeeId: e, date: d, cell: { status: "WO" } }];
      const helpers: string[] = [];
      for (const [pid, emps] of plan.assigned) {
        for (const h of emps) {
          const hc = patched.cells[h][d];
          const already = edits.find((x) => x.employeeId === h);
          const cf = [...new Set([...(already?.cell.coverFor ?? hc.coverFor ?? []), pid])];
          if (already) already.cell = { ...already.cell, coverFor: cf };
          else edits.push({ employeeId: h, date: d, cell: { ...hc, coverFor: cf } });
          helpers.push(name(ctx, h));
        }
      }
      drafts.push({
        kind: "TAKE_OFF",
        title: `Give ${name(ctx, e)} a weekly off on ${prettyDate(d)}${helpers.length ? ` (cover: ${[...new Set(helpers)].join(", ")})` : ""}`,
        why: plan.totalShort > 0 ? "Required coverage still falls short that day." : "Required coverage holds that day.",
        edits,
      });
    }
  }

  if (issue.code === "AVAILABILITY_CONFLICT" && issue.employeeId && date) {
    const need = ctx.fixed.get(issue.employeeId)?.get(date);
    if (need) drafts.push({ kind: "RESTORE", title: `Restore the approved ${need === "LEAVE" ? "leave" : "comp-off"} for ${name(ctx, issue.employeeId)} on ${prettyDate(date)}`, why: "Approved leave cannot be overridden.", edits: [{ employeeId: issue.employeeId, date, cell: { status: need } }] });
  }
  if ((issue.code === "COVER_NOT_WORKING" || issue.code === "COVER_OVERLOAD") && issue.employeeId && date) {
    const c = cellOf(roster, issue.employeeId, date);
    if (c) drafts.push({ kind: "CLEAR_COVER", title: `Remove ${name(ctx, issue.employeeId)}'s cover duty on ${prettyDate(date)}`, why: "This may reopen a coverage gap; check the result.", edits: [{ employeeId: issue.employeeId, date, cell: { status: c.status } }] });
  }
  if (issue.code === "IDLE_WORK" && issue.employeeId && date) {
    const nat = naturalStatus(ctx, issue.employeeId, date);
    drafts.push({ kind: "MAKE_OFF", title: `Make ${prettyDate(date)} ${nat === "PH" ? "a public holiday" : "a closed day"} for ${name(ctx, issue.employeeId)}`, why: "None of their processes operate that day.", edits: [{ employeeId: issue.employeeId, date, cell: { status: nat === "WORK" ? "WO" : nat } }] });
  }

  return drafts
    .map((d) => ("eval" in d ? (d as unknown as Fix) : evaluate(data, roster, base, issue, d)))
    .sort(rank)
    .slice(0, limit);
}

function stripEval(f: Fix): Draft {
  const { eval: _e, id: _i, ...rest } = f;
  void _e; void _i;
  return rest;
}

const REPAIRABLE = new Set(["NO_COVERAGE", "UNDERSTAFFED", "WEEKLY_OFF_SHORTFALL", "MAX_CONSECUTIVE", "AVAILABILITY_CONFLICT", "COVER_NOT_WORKING", "COVER_OVERLOAD"]);

/** Applies only fixes that resolve their issue without creating a new error.
 *  Anything that needs a judgement call is left for the manager. */
export function autoRepair(data: AppData, roster: Roster, maxSteps = 40): { roster: Roster; applied: { issue: Issue; fix: Fix }[]; remaining: Issue[] } {
  let cur = roster;
  const applied: { issue: Issue; fix: Fix }[] = [];
  const skipped = new Set<string>();
  for (let step = 0; step < maxSteps; step++) {
    const v = validateRoster(data, cur);
    const next = v.issues.find((i) => i.severity === "error" && REPAIRABLE.has(i.code) && !skipped.has(i.id));
    if (!next) return { roster: cur, applied, remaining: v.issues.filter((i) => i.severity === "error") };
    const fix = suggestFixes(data, cur, next, 6).find((f) => f.eval.resolves && f.eval.newErrors === 0 && f.kind !== "CROSS_COVER");
    if (!fix) {
      skipped.add(next.id);
      continue;
    }
    cur = applyEdits(cur, fix.edits);
    applied.push({ issue: next, fix });
  }
  return { roster: cur, applied, remaining: validateRoster(data, cur).issues.filter((i) => i.severity === "error") };
}
