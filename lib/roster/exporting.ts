import { buildCtx } from "./ctx";
import { DOW, dow, dayNum } from "./dates";
import type { AppData, Roster, Status } from "./types";

const CODE: Record<Status, string> = { WORK: "W", WO: "WO", PH: "PH", LEAVE: "L", COMP: "C", CLOSED: "CL" };

const q = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** One row per employee, one column per day. "W+" marks a working day on cover duty. */
export function rosterToCsv(data: AppData, roster: Roster): string {
  const ctx = buildCtx(data, roster.month);
  const head = ["Employee", "Pod", "Processes", ...ctx.days.map((d) => `${dayNum(d)} ${DOW[dow(d)]}`)];
  const rows = [head.map(q).join(",")];
  for (const e of data.employees) {
    const procs = (ctx.primaryOf.get(e.id) ?? []).map((p) => `${ctx.brand.get(ctx.proc.get(p)!.brandId)?.name} ${ctx.proc.get(p)!.name}`).join("; ");
    const cells = ctx.days.map((d) => {
      const c = roster.cells[e.id]?.[d];
      return c ? CODE[c.status] + (c.coverFor?.length ? "+" : "") : "";
    });
    rows.push([e.name, ctx.pod.get(e.podId)?.name ?? "", procs, ...cells].map(q).join(","));
  }
  return rows.join("\n") + "\n";
}
