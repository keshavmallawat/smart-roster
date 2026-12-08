import Link from "next/link";

const RULES: [string, string][] = [
  ["Operating calendar", "Each process has its own: every day of the year, every day except public holidays, or closed Sundays and public holidays. It is separate from any person's schedule, and it decides how many people are needed on a given day."],
  ["Required headcount", "A normal-day minimum per process, with optional weekday overrides (say, two on Mondays) and date overrides (two on 25 and 26 Jan). A date override beats a weekday override."],
  ["Coverage beats weekly offs", "If giving someone their off would leave a process short, the roster keeps the coverage and reports the missing off as a blocking problem. It never quietly drops an off or a process."],
  ["Hard rules (block publishing)", "Every open process fully staffed, nobody on approved leave scheduled to work, nobody over the consecutive-days limit, full weeks get their weekly offs, cover only from people who are working and within their cover capacity."],
  ["Soft rules (shown, never block)", "Preferred off days, covering a process you aren't trained on, working on a day nobody needs you, comp-offs owed for holidays worked."],
  ["Single-person brands", "A brand with one person is flagged as a single point of failure up front. When that person is out, a trained backup is the only way to cover it, and if none is free the gap stays red with the reason."],
  ["Nothing is silent", "Every problem says what is wrong, why, and who could fix it. Fix suggestions are each tried on a copy of the roster first and labelled with what they would break."],
];

export default function GuidePage() {
  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-lg font-semibold">How this works</h1>
      <p className="mb-6 text-sm text-zinc-600">The short version of the rules the roster follows. The README has the full reasoning.</p>
      <dl className="flex flex-col gap-4">
        {RULES.map(([t, d]) => (
          <div key={t} className="rounded-lg border border-zinc-200 bg-white p-4">
            <dt className="text-sm font-semibold">{t}</dt>
            <dd className="mt-1 text-sm text-zinc-700">{d}</dd>
          </div>
        ))}
      </dl>
      <h2 className="mb-2 mt-8 text-base font-semibold">A quick tour</h2>
      <ol className="list-decimal space-y-1.5 pl-5 text-sm text-zinc-700">
        <li>On the <Link href="/" className="underline">Roster</Link>, switch between company, pod, brand, process and employee views.</li>
        <li>Click a red coverage number to see exactly who is and isn&apos;t available for that process that day.</li>
        <li>Click any person&apos;s day to change it. You see what the edit breaks before you save it.</li>
        <li>On <Link href="/changes" className="underline">Changes</Link>, load a scenario such as a single-person brand losing its only employee and read the impact before approving.</li>
        <li>Publishing stays disabled while any blocking problem exists.</li>
      </ol>
    </div>
  );
}
