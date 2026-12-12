# Smart Roster

A monthly roster tool for a company that runs customer-facing processes (CS, accounts, NDR, retention) for many brands. You set up people, pods, brands, processes and operating rules. It builds the month, checks it against those rules, and tells you in plain words what is wrong and what could fix it. It will not let you publish a roster that has a hard-rule problem.

Live app: https://smart-roster-six.vercel.app/
Built for the Datastraw AI + Tech Intern assessment by Keshav Vishnu Mallawat.

## What it does

- Generates a roster for any month. The sample company is 34 people in 4 pods, 20 brands and 40 processes, with January 2027 loaded.
- Each process has its own operating calendar: all 365 days, every day except public holidays, or closed on Sundays and public holidays. Minimum staffing can be overridden per weekday and per date. The calendar says when a process runs. It is stored separately from anyone's schedule.
- Five views of the same roster: company, pod, brand, process, employee.
- Hard rules block publishing. Preferences are shown but never block it. The two are kept apart in the code and on screen.
- Click any day to edit it. Before you save, the app shows what the edit would break or fix.
- Changes after publishing (leave, comp-off, a new staffing rule) are tried on a copy first. You see which processes are affected, what breaks, and a list of fixes that were each checked before being shown.
- CSV export, a change log, and a "setup changed, regenerate" warning when the data no longer matches the roster.

What I did not build: AI-written explanations, shift times (the roster is day-level), per-user logins, or notifications. See the last two sections.

## Run it locally

You need Node 20 or newer.

```
npm install
npm run dev
```

Open http://localhost:3000. With no environment variables it keeps everything in the browser (localStorage), so it works straight away. "Reset sample data" in the top bar restores the sample company.

```
npm test          # 102 tests, including a randomized check against a brute-force coverage counter
npm run typecheck
npm run build
```

## Shared storage with Supabase (optional)

Without this, each browser has its own copy. With it, everyone sees the same data.

1. Create a Supabase project.
2. Run `supabase/schema.sql` in its SQL editor. It creates one table, `documents`.
3. Copy `.env.example` to `.env.local` and fill in `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
4. On Vercel, add the same two variables under Project Settings, then redeploy.

The service key is only read inside `app/api/state/route.ts`, on the server. The browser never sees it. By default there is no login: anyone with the link can edit. That is fine for a demo and wrong for real use. To turn on a shared password, set `APP_PASSWORD` (and optionally `SESSION_SECRET`) next to the Supabase variables. The storage route then answers 401 until someone signs in, and the session cookie lasts 12 hours. It is one shared password, not per-user accounts.

## How the code is laid out

```
lib/roster/types.ts      the data model
lib/roster/calendar.ts   operating rules and required headcount per day
lib/roster/generate.ts   roster generation
lib/roster/coverage.ts   who covers what, per process per day
lib/roster/validate.ts   hard rules, preferences, plain-language explanations
lib/roster/suggest.ts    candidate fixes, each re-validated
lib/roster/changes.ts    what-if preview for leave and rule changes
lib/roster/seed.ts       the sample company
app/                     pages: roster, changes, setup, guide
app/api/state/route.ts   storage endpoint
tests/                   unit, scenario and randomized tests
```

`docs/decisions.md` logs every design decision and the alternative I turned down.

## Assumptions

I made these calls where the brief was silent. Change them in `lib/roster/` if your company works differently.

- The roster is day-level. A person is working or not working on a day. There are no shifts or hours.
- Coverage beats weekly offs. If giving someone their off would leave a process short, the app keeps the coverage and reports the missing off as a blocking problem.
- Weekly offs are required only in full Monday to Sunday weeks. A partial week at the edge of a month needs none, and the consecutive-days limit protects people across the boundary.
- Nobody works more than 6 days in a row. Any non-working day (off, leave, holiday, client-closed) counts as rest.
- A person on several processes has an allocation per process that must total 100% or less.
- Pod leads have no process assignment. They follow the company default calendar.
- Floaters are people with backup assignments only. They count towards a process only on days the roster puts them on cover for it.

## The questions in the brief

### 1. How did you model brands, processes, employees, pods and rules?

Everything lives in one plain data object (`AppData`), so adding a brand or changing a rule is a data edit and never a code edit.

A pod has a lead and owns brands. A brand has processes. A process has an operating calendar (which weekdays it is closed, and whether it runs on public holidays), a normal-day minimum, and optional overrides by weekday and by date. A date override beats a weekday override.

People connect to processes through assignments. An assignment is either primary (counts towards coverage whenever the person works, with an allocation percentage) or backup (trained to cover, counts only when the roster puts them on cover that day). That one idea handles shared processes, people who span brands, and floaters.

Required headcount for a process on a date comes from the calendar and the overrides. A person's own state on a date (working, weekly off, leave, comp-off, public holiday, client-closed) comes from the roster. The two never get mixed up: a process can be closed while the person is "working", and the app flags that as idle work.

### 2. How does generation work, and how do you validate it?

Generation is greedy with a repair step, in a fixed order:

1. Place what is already decided: approved leave and comp-offs, locked cells, and days that are naturally closed or holidays.
2. Choose weekly offs. Floaters go first, because they are the flexible cover for everyone else. Then people with the least slack. A weekday is scored on the person's preference, on fairness against peers in the same brand, pod and company, and on whether taking that day off still leaves every process covered.
3. If someone cannot get an off without breaking coverage, try swapping with a colleague's off.
4. Break up any run longer than the consecutive-days limit.
5. Fill remaining gaps with backups. This is a max-flow matching, so one backup is never double-booked and nobody is pushed past their cover capacity.

Validation is a separate module that knows nothing about how the roster was built. It recounts coverage from the cells and checks every rule, so it also catches mistakes from manual edits. The tests include a randomized check: 60 random companies on every run (I ran 500 once), each compared against a deliberately simple brute-force coverage counter written independently of the app's own code. That check found a real double-booking bug in an earlier version of the cover matching, which is why it is a max-flow now.

Greedy is not optimal. If the generator cannot place something, it leaves it visible as a problem instead of hiding it.

### 3. How do you handle single-employee brands versus multi-employee brands?

Most brands (16 of 20 in the sample) have one person. For those, coverage on every operating day depends on that person, so the app treats it as a risk from the start. A process with one person and no trained backup gets a "single point of failure" note in the setup check (a warning if it runs seven days a week, since a weekly off is then impossible). In the sample, four floaters are trained as backups across pods, so those notes are cleared and leave has somewhere to go.

For a brand that is closed on Sundays, the closed Sunday already counts as the person's rest day, so they do not need a separate weekly off that week. For a seven-day brand, the weekly off has to come from a backup covering that day, and the generator plans floaters first for that reason.

For brands with two or three people, the minimum is usually one on a normal day, so the extra people create slack. The generator uses that slack to spread weekly offs fairly and to lend people as cover. Some processes need more than one person on certain days (Monday for one NDR process, two specific dates for one CS process), and the same rules handle that with no special case.

### 4. What happens when a sole employee becomes unavailable on a required day?

The Changes page has this as a loadable scenario (Vikram Singh, the only person on Bold Brew Coffee CS, leave on 12 and 13 January).

The app records the leave on a copy, recounts coverage, and reports "Bold Brew Coffee CS has nobody on Tue 12 Jan (needs 1)" along with who is and isn't available and why. It then lists fixes, each run through the validator first. The best one is to put a trained backup (Farhan Ali) on cover, labelled "resolves it, no new blocking problems". Other options borrow people who are not trained on that process. Those are shown but marked as needing a manager's judgement, and auto-repair never applies them.

If you approve without choosing a fix, the gap stays red, publishing stays blocked, and the change log says so. A published roster that gets a change reopens as a draft.

When one of three people is out (Neha Joshi on Loomcraft Home), the same preview shows no new problems because the other two can absorb it, and it says so. The check is real, not assumed: it recounts.

### 5. How are conflicts and insufficient staffing detected and shown?

Every problem has a code, a severity, a tier (mandatory or preference), a plain-English message, and detail lines. An example: "Bold Brew Coffee CS has nobody on Tue 12 Jan (needs 1)", followed by who is on leave and who is a backup but already busy.

Mandatory problems (blocking): nobody covering, understaffed, weekly off missing, too many days in a row, scheduled during approved leave, cover given by someone who is not working or is over capacity, impossible requirements (a process that needs 3 but has 2 people), and overallocation above 100%.

Preferences (never blocking): a preferred day off not met, cover from someone not trained on that process, working on a day nobody needs them. Comp-offs owed for holidays worked show as notes.

On screen: a coverage row per process with have/needed per day, red where short. Click a red cell to see who is and isn't available. The issues panel groups problems into "must fix", "preferences", and "notes", and each has a "suggest fixes" button.

### 6. What is automated and what is left to people?

Automated: generating the month, placing weekly offs, matching backups to gaps, recounting coverage after every edit, previewing the impact of a change, ranking candidate fixes, and a limited auto-repair that applies only fixes which resolve their problem with zero new blocking problems.

Left to a person: approving or declining leave, choosing between fixes when none is clean, using someone untrained, deciding that a gap is acceptable, asking someone to work an off day, and publishing. I kept untrained cover and weekly-off recalls out of auto-repair on purpose. They trade one person's situation against another's, and a script should not decide that.

Locked days are a manager's decision recorded in the roster. Regenerating never overwrites them.

### 7. What would change if the team doubled?

Honest answer, by what breaks first:

- Fix suggestions re-run the full validator once per candidate. Generating and validating a whole month takes about 110 ms here at 34 people, which is fine, but candidate checking is the part that grows fastest. I would make validation incremental, touching only the processes and days an edit affects.
- Generation and validation run in the browser. At a few hundred people I would move them to the server and cache by month.
- The grid renders every person and day. It would need row virtualisation.
- Storage keeps one JSON document per month and last write wins. Two managers editing at once would overwrite each other. This needs real tables, row-level updates, and version checks.
- No logins today. Doubling the team means roles: a pod lead edits their pod, a manager approves leave and publishes.
- The greedy generator would start leaving more unplaced offs. The next step is a constraint solver (OR-Tools CP-SAT) for the placement step, with the current validator kept as the independent check on whatever it produces.

### 8. What would you do with one more week?

In order:

1. Logins and roles, and per-row storage with conflict detection. This is the biggest gap between a demo and something a team could use.
2. Shifts and hours, instead of day-level only.
3. Leave requests entered by employees, and an approval inbox for managers.
4. A fairness report over several months (weekend load, holiday load, cover load per person) so the generator can balance across months and not just within one.
5. Plain-language explanations written by a language model on top of the existing structured reasons, for example a short summary of a month's problems for a pod lead. The structured data is already there, so this is a thin layer, and I held off because the brief put reliability and accuracy first.
6. Browser-level end-to-end tests. Right now the scheduling logic is well covered and the UI is checked by hand.

## Known limits

- Greedy generation, not an optimal solver.
- Day-level roster only.
- No authentication. Anyone with the link can edit and can reset the sample data.
- Last write wins on shared storage.
- The partial-week rule means someone could get a short stretch with fewer offs across a month boundary. The 6-day limit bounds it.
