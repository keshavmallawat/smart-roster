import type { ISODate, Month } from "./types";

export const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function parseDate(d: ISODate): Date {
  return new Date(`${d}T00:00:00Z`);
}
export function toISO(dt: Date): ISODate {
  return dt.toISOString().slice(0, 10);
}
export function addDays(d: ISODate, n: number): ISODate {
  const dt = parseDate(d);
  dt.setUTCDate(dt.getUTCDate() + n);
  return toISO(dt);
}
/** 0 = Sunday ... 6 = Saturday */
export function dow(d: ISODate): number {
  return parseDate(d).getUTCDay();
}
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((parseDate(a).getTime() - parseDate(b).getTime()) / 86400000);
}
export function monthDays(month: Month): ISODate[] {
  const [y, m] = month.split("-").map(Number);
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
}
export function rangeDays(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  if (to < from) return out;
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
export function mondayOf(d: ISODate): ISODate {
  return addDays(d, -((dow(d) + 6) % 7));
}
export interface Week {
  start: ISODate; // Monday of the week, even if it falls before the month
  days: ISODate[]; // only the days inside the month
}
export function clippedWeeks(days: ISODate[]): Week[] {
  const out: Week[] = [];
  for (const d of days) {
    const s = mondayOf(d);
    const last = out[out.length - 1];
    if (last && last.start === s) last.days.push(d);
    else out.push({ start: s, days: [d] });
  }
  return out;
}
export function dayNum(d: ISODate): number {
  return Number(d.slice(8, 10));
}
export function prettyDate(d: ISODate): string {
  const dt = parseDate(d);
  return `${DOW[dt.getUTCDay()]} ${dt.getUTCDate()} ${MONTHS[dt.getUTCMonth()]}`;
}
export function monthLabel(month: Month): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
export function shiftMonth(month: Month, n: number): Month {
  const [y, m] = month.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
}
export function monthOf(d: ISODate): Month {
  return d.slice(0, 7);
}
