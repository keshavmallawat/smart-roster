# Design decisions

One entry per decision, with the alternatives I turned down. The README has the summary; this is the detail.

## D-001 Scheduling engine is a deterministic greedy fill plus a repair pass
**Decision:** The generator places weekly offs and leaves first, fills required coverage day by day, then runs a repair pass over any gaps. Plain TypeScript, no solver library.
**Why:** 30-odd people over one month is a small problem. Greedy plus repair is fast and easy to explain, and when it fails I know exactly which brand, process and day had nobody eligible. That makes "why is this infeasible" a straight answer instead of something dug out of a solver.
**Rejected:**
- CP-SAT / OR-Tools. Gives optimal rosters and proofs of infeasibility, but needs a Python service deployed separately (cold starts, second thing to break during their test) and the explanation of a failure is much harder to produce.
- LLM-generated rosters. Non-deterministic. The brief says reliable scheduling beats a good-looking UI, and a quietly wrong roster is the worst result here.
**Cost we accept:** Not optimal. Fairness of weekly offs is a heuristic, not a guarantee.
**Revisit if:** Team and brand count double. Then swap the generator for CP-SAT and keep the validator (D-002) unchanged. This is also the honest answer to README question 7.

## D-002 The validator is the single source of truth
**Decision:** One validator checks any roster against all rules, whether the generator made it or a person hand-edited it. The generator never decides on its own that a roster is valid.
**Why:** Two code paths that each "know" the rules will drift apart. With one validator, manual edits, regeneration after a leave change, and the demo all use the same checks. It also makes the generator replaceable (D-001).
**Rejected:** Validation logic embedded inside the generator.
**Cost we accept:** Slightly more code up front.

## D-003 No LLM in the scheduling path
**Decision:** Generation and validation are deterministic. An AI explanation layer could be added later, and it would only reword conflicts the validator has already found.
**Why:** The brief puts correctness first. An LLM can never be the thing that decides whether coverage is met.
**Rejected:** AI-driven scheduling or AI-driven validation.

## D-004 Stack is Next.js with TypeScript, deployed on Vercel
**Decision:** Next.js (App Router) and TypeScript, deployed to Vercel.
**Why:** One language end to end, one deployment, and the author already ships client sites on Vercel.
**Rejected:** Next.js plus a separate Python API. Adds a second deployment and gives nothing this problem needs.

## D-005 Data lives in Supabase Postgres
**Decision:** Employees, brands, processes, pods, assignments, rules, holidays, leaves and rosters are stored in Supabase Postgres.
**Why:** The brief asks for a central database that the ops manager edits without code changes. Edits must persist and look the same to every reviewer on any device.
**Rejected:** localStorage with a JSON seed and no backend. About two hours faster and nothing to configure, but a reviewer on another laptop sees different data and the app looks like a toy.
**Cost we accept:** An hour or two of setup, and keys or row-level security can eat more than that. We take that risk on purpose.

## D-006 Scheduling and validation code is a pure TypeScript module with no I/O
**Decision:** The solver and validator take plain data in and return plain data out. The same module runs in the browser and on the server, and is unit tested on its own.
**Why:** Manual edits get checked instantly in the browser with no round trip. Tests prove the logic before any UI exists.
**Rejected:** Validation only on the server (slow feedback while editing) or only in the browser (nothing stops a bad save).

## D-007 Shared demo data with a reset button, no login
**Decision:** The deployed app has one shared dataset and a "Reset sample data" button. No authentication.
**Why:** Reviewers will click around and break things. A reset button fixes that in one click, and a login adds setup friction for a person who just wants to test it.
**Rejected:** Per-user accounts. Not what they are grading.
**Cost we accept:** Anyone with the link can edit. Fine for an assessment, and I will state it in the README.

## D-008 Scope: lean core plus three extras
**Decision:**
- Core: data model, sample data, generator, validator (mandatory vs preference), the five views, manual editing with live validation, the change demo.
- Extras: backup resource recommendations (needed for the change demo anyway), fair spread of weekly offs, CSV export.
- Skipped: approval workflows, notifications on roster change, comparison of alternative plans.
**Why:** The brief says to prioritise reliable scheduling, accurate coverage and clear conflict detection over features for their own sake. The three extras are cheap on this design. The skipped ones cost the most time for the least credit.
**Rejected:** Building every optional item. That is how people ship nine half-working features and an invalid roster.

## D-009 A single employee on a 365-day brand is flagged, never hidden
**Decision:** If a brand runs 365 days with one assigned employee, that employee cannot take a legal weekly off without leaving a gap. The system reports the gap as a mandatory-coverage conflict and recommends a backup from the same pod. It does not silently skip the weekly off or silently double-book someone.
**Why:** This looks like the situation the brief is testing. "Not silently generating an invalid roster" is an explicit requirement. It is also the basis of the change demo.
**Rejected:** Auto-assigning a backup with no manager involvement. Backup choice has real side effects (it can open a gap on the backup's own brands), so a person confirms it.

## D-010 Two constraint tiers: mandatory and preference
**Decision:** Mandatory: required client coverage, minimum staffing on required days, no one assigned while on approved leave or comp-off. Preference: preferred weekly-off day, fair spread of offs. A mandatory rule always wins over a preference. A broken preference is a warning. A broken mandatory rule blocks publishing.
**Why:** Straight from the brief (section D). Needed so the conflict list can rank what matters.

## D-011 Operating calendar is separate from the employee schedule
**Decision:** Each process has its own operating-calendar rule (365 days, daily except public holidays, or Sundays and public holidays off), stored as data. An employee's roster is a separate thing. Required coverage for a day is derived from the process calendar. Who actually works is derived from the roster.
**Why:** The brief says to distinguish them explicitly. It also means new brands and rules are added by editing data, with no code change.
**Rejected:** One calendar per employee. It cannot express two processes of the same brand with different operating days.

## D-015 Required coverage beats a weekly off, and the unplaced off is reported
**Decision:** When a weekly off and required coverage cannot both hold, the generator keeps the coverage, leaves that weekly off unplaced, and the validator reports WEEKLY_OFF_SHORTFALL as a blocking error with the reason. It never quietly breaks coverage to give someone a day off.
**Why:** The brief says required client coverage takes priority over a preferred weekly-off day. Which of the two to bend is a manager's call, so the app shows the problem and the options.
**Proof:** A randomised test (500 companies run once, 60 kept in the suite) checks that every coverage gap in a generated roster also exists in a roster with no weekly offs at all.

## D-016 Floaters are planned first
**Decision:** People who only hold backup assignments (floaters) get their own rest day placed first. Everyone else plans around it.
**Why:** The first version planned floaters last and one of them ended up working 10 days in a row, because only awkward days were left. Reserving their rest day first lets single-employee brands pick other days.

## D-017 Cover is matched with a max-flow, one slot per person per process
**Decision:** Gaps are filled from backups using a maximum flow (source, process, backup, sink). A backup can fill at most one slot per process.
**Why:** My first matcher let one backup fill both missing slots of a process that needed two people. The randomised test caught it as a hidden coverage gap. The max-flow fixes it and cannot be blocked by a greedy pick.

## D-018 Weekly rest rules and what counts as rest
**Decision:** Weekly offs are required only in full Monday to Sunday weeks inside the month. A partial week at either end needs none. The limit of 6 consecutive working days applies across the month. Any non-working day (weekly off, leave, comp-off, public holiday, client-closed day) counts as rest.
**Why:** My first rule demanded a rest day in the last 4 days of December, but the Sunday of that week falls in January's roster. That produced false errors. The 6-day limit protects people across month boundaries.
**Assumption:** the day before the first of the month is treated as a rest day, because the previous month's roster is not available to the app.

## D-019 The roster is day-level, with no shifts
**Decision:** One status per person per day: working, weekly off, public holiday, leave, comp-off or client-closed. There are no shift times.
**Why:** The brief gives no shift data, and its coverage requirement is per day. "Overlapping responsibilities" is handled as over-allocation (above 100%) and as cover overload (more cover duties than a person's limit).
**Revisit if:** shift data appears. The status would become a status plus a shift code.

## D-020 People on several processes and brands
**Decision:** Any number of assignments per person. Primary assignments carry an allocation percentage and must add up to 100% or less. When the person works, they count towards every process they are primary on. Backup assignments carry no allocation and only count when the roster puts the person on cover for that day, up to their cover limit.
**Why:** Matches how the brief describes shared staff. Over-allocation is a blocking config error.

## D-021 Fix suggestions are tested, and the manager picks
**Decision:** For each blocking issue the app lists concrete fixes (put a backup on cover, recall someone from a weekly off and move it, give a weekly off with cover, borrow an untrained colleague). Each is applied to a copy of the roster and run through the validator, so the screen shows whether it resolves the issue and what new problems it causes. Auto-repair applies only fixes that resolve the issue with zero new errors, and never an untrained borrow.
**Why:** The manager should see the impact before deciding. Anything that needs a judgement call stays flagged.

## D-022 Persistence through one small server route, with a local fallback
**Decision:** The browser talks to /api/state. On the server, Supabase stores one row per document (the configuration, and one per month's roster) as JSON, using the service key that never reaches the browser. If the Supabase variables are missing, the app falls back to browser localStorage so it still runs anywhere.
**Why:** No row-level security or keys in the browser, and it works the moment someone clones the repo.
**Cost we accept:** Documents as JSON are less queryable than typed tables. Typed columns are the first thing I would harden after submission.

## D-023 Testing strategy
**Decision:** Unit tests for dates and calendars, behaviour tests on the sample company, tests of bad manual edits, tests of each change scenario, and randomised companies checked against an independent brute-force coverage count.
**Result so far:** 102 tests passing. 500 random companies passed in a one-off run.
