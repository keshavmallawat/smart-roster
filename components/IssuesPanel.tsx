"use client";

import { useMemo, useState } from "react";
import { applyEdits, suggestFixes, type Fix } from "@/lib/roster/suggest";
import { prettyDate } from "@/lib/roster/dates";
import { useStore } from "@/lib/store";
import type { Issue } from "@/lib/roster/types";
import { Btn, Card, Pill, cx } from "./ui";
import { FixList } from "./FixList";

const FIXABLE = new Set(["NO_COVERAGE", "UNDERSTAFFED", "WEEKLY_OFF_SHORTFALL", "MAX_CONSECUTIVE", "AVAILABILITY_CONFLICT", "COVER_NOT_WORKING", "COVER_OVERLOAD", "IDLE_WORK"]);

const CODE_NAME: Record<string, string> = {
  NO_COVERAGE: "Nobody covering",
  UNDERSTAFFED: "Understaffed",
  WEEKLY_OFF_SHORTFALL: "Weekly off missing",
  MAX_CONSECUTIVE: "Too many days in a row",
  AVAILABILITY_CONFLICT: "Scheduled on approved leave",
  COVER_NOT_WORKING: "Cover while not working",
  COVER_OVERLOAD: "Cover overload",
  UNTRAINED_COVER: "Untrained cover",
  IDLE_WORK: "Working on a closed day",
  PREFERENCE_MISSED: "Preference not met",
  COMP_OFF_OWED: "Comp-off owed",
  OVERALLOCATED: "Over 100% allocated",
  NO_PRIMARY_STAFF: "Process has nobody",
  IMPOSSIBLE_REQUIREMENT: "Requirement can't be met",
  SINGLE_POINT_OF_FAILURE: "Single point of failure",
  BROKEN_REFERENCE: "Broken reference",
};

function IssueRow({ issue, onFocus }: { issue: Issue; onFocus?: (i: Issue) => void }) {
  const { data, roster, setRoster } = useStore();
  const [open, setOpen] = useState(false);
  const fixes = useMemo<Fix[] | null>(() => (open && roster ? suggestFixes(data, roster, issue, 5) : null), [open, data, roster, issue]);
  const tone = issue.severity === "error" ? "red" : issue.severity === "warning" ? "amber" : "zinc";
  return (
    <li className="rounded-md border border-zinc-200 p-3">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Pill tone={tone}>{CODE_NAME[issue.code] ?? issue.code}</Pill>
            {issue.date && <span className="text-xs text-zinc-500">{prettyDate(issue.date)}</span>}
          </div>
          <p className="mt-1 text-sm text-zinc-900">{issue.message}</p>
          {issue.detail.length > 0 && (
            <ul className="mt-1 list-disc pl-5 text-xs text-zinc-600">
              {issue.detail.map((d, i) => <li key={i}>{d}</li>)}
            </ul>
          )}
        </div>
        <div className="flex shrink-0 flex-col gap-1">
          {(issue.date && (issue.employeeId || issue.processId)) && onFocus && <Btn small tone="quiet" onClick={() => onFocus(issue)}>Show</Btn>}
          {FIXABLE.has(issue.code) && <Btn small onClick={() => setOpen((o) => !o)}>{open ? "Hide fixes" : "Suggest fixes"}</Btn>}
        </div>
      </div>
      {open && fixes && roster && (
        <div className="mt-3">
          <FixList fixes={fixes} onApply={(f) => setRoster(applyEdits(roster, f.edits), `Applied: ${f.title}`)} />
        </div>
      )}
    </li>
  );
}

function Group({ title, tone, issues, onFocus, startOpen, cap = 40 }: { title: string; tone: "red" | "amber" | "zinc"; issues: Issue[]; onFocus?: (i: Issue) => void; startOpen: boolean; cap?: number }) {
  const [open, setOpen] = useState(startOpen);
  const [all, setAll] = useState(false);
  if (issues.length === 0) return null;
  const shown = all ? issues : issues.slice(0, cap);
  return (
    <div>
      <button className="mb-2 flex w-full items-center gap-2 text-left" onClick={() => setOpen((o) => !o)}>
        <Pill tone={tone}>{issues.length}</Pill>
        <span className="text-sm font-semibold text-zinc-900">{title}</span>
        <span className="ml-auto text-xs text-zinc-400">{open ? "Hide" : "Show"}</span>
      </button>
      {open && (
        <>
          <ul className="flex flex-col gap-2">{shown.map((i) => <IssueRow key={i.id} issue={i} onFocus={onFocus} />)}</ul>
          {!all && issues.length > cap && <Btn small className="mt-2" onClick={() => setAll(true)}>Show all {issues.length}</Btn>}
        </>
      )}
    </div>
  );
}

export function IssuesPanel({ issues, onFocus, className }: { issues: Issue[]; onFocus?: (i: Issue) => void; className?: string }) {
  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");
  const infos = issues.filter((i) => i.severity === "info");
  return (
    <Card title="What needs attention" className={className}>
      {errors.length === 0 && (
        <p className={cx("mb-4 rounded-md px-3 py-2 text-sm", "bg-emerald-50 text-emerald-900")}>
          No mandatory problems. Every required process has enough people on every day it operates, and nobody breaks a hard rule.
        </p>
      )}
      <div className="flex flex-col gap-5">
        <Group title="Must fix before publishing" tone="red" issues={errors} onFocus={onFocus} startOpen />
        <Group title="Preferences and warnings (never block publishing)" tone="amber" issues={warnings} onFocus={onFocus} startOpen={errors.length === 0} />
        <Group title="Notes" tone="zinc" issues={infos} onFocus={onFocus} startOpen={false} />
      </div>
    </Card>
  );
}
