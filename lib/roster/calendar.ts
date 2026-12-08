import { dow } from "./dates";
import type { CalendarRule, ISODate, Process } from "./types";

export const CALENDAR_PRESETS = {
  ALL_365: {
    label: "Every day, including Sundays and holidays (365)",
    rule: { closedWeekdays: [], operatesOnHolidays: true } as CalendarRule,
  },
  DAILY_EXCEPT_PH: {
    label: "Every day except public holidays",
    rule: { closedWeekdays: [], operatesOnHolidays: false } as CalendarRule,
  },
  SUN_PH_OFF: {
    label: "Closed on Sundays and public holidays",
    rule: { closedWeekdays: [0], operatesOnHolidays: false } as CalendarRule,
  },
} as const;

export type PresetKey = keyof typeof CALENDAR_PRESETS;

export function presetOf(rule: CalendarRule): PresetKey | "CUSTOM" {
  const closed = [...rule.closedWeekdays].sort().join(",");
  for (const [key, p] of Object.entries(CALENDAR_PRESETS)) {
    if ([...p.rule.closedWeekdays].sort().join(",") === closed && p.rule.operatesOnHolidays === rule.operatesOnHolidays) {
      return key as PresetKey;
    }
  }
  return "CUSTOM";
}

export function operates(rule: CalendarRule, date: ISODate, holidays: Set<ISODate>): boolean {
  if (rule.closedWeekdays.includes(dow(date))) return false;
  if (holidays.has(date) && !rule.operatesOnHolidays) return false;
  return true;
}

/** People a process needs on a date. 0 when the client is closed. */
export function requiredStaff(p: Process, date: ISODate, holidays: Set<ISODate>): number {
  if (!operates(p.calendar, date, holidays)) return 0;
  const byDate = p.dateMin?.[date];
  if (byDate !== undefined) return byDate;
  const byDay = p.weekdayMin?.[dow(date)];
  if (byDay !== undefined) return byDay;
  return p.minStaff;
}
