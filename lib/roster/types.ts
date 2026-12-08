// Core domain types. Everything the scheduler needs lives in AppData, so new
// brands, processes, pods and rules are data edits, never code edits.

export type ISODate = string; // YYYY-MM-DD
export type Month = string; // YYYY-MM

/** WORK = rostered to work. WO = weekly off. PH = public holiday (client closed).
 *  LEAVE / COMP = approved leave / comp-off. CLOSED = none of the employee's
 *  processes operate that day (for example a Sunday for a Sundays-off brand). */
export type Status = "WORK" | "WO" | "PH" | "LEAVE" | "COMP" | "CLOSED";

/** Operating calendar of a process: which weekdays it is closed (0 = Sunday)
 *  and whether it still runs on public holidays. */
export interface CalendarRule {
  closedWeekdays: number[];
  operatesOnHolidays: boolean;
}

export interface Pod {
  id: string;
  name: string;
  leadId: string; // an employee
}

export interface Brand {
  id: string;
  name: string;
  podId: string; // owning pod
}

export interface Process {
  id: string;
  brandId: string;
  name: string; // CS, ACC, NDR, Retention ...
  calendar: CalendarRule;
  /** Minimum people needed on a normal operating day. */
  minStaff: number;
  /** Override by weekday (0 = Sunday). */
  weekdayMin?: Record<number, number>;
  /** Override for a specific date. Wins over weekdayMin. */
  dateMin?: Record<ISODate, number>;
}

export interface Employee {
  id: string;
  name: string;
  podId: string;
  title?: string;
  /** Rest days needed per full Monday-Sunday week. */
  weeklyOffsPerWeek: number;
  /** Soft preference. Weekdays 0-6. Never beats required coverage. */
  preferredOffDays: number[];
  /** How many processes this person can cover on one day as a backup. Default 1. */
  coverCapacity?: number;
  /** Override of the company-wide limit on consecutive working days. */
  maxConsecutive?: number;
}

/** primary = counts towards the process's coverage whenever the person works.
 *  backup  = trained to cover; only counts when the roster puts them on cover. */
export interface Assignment {
  id: string;
  employeeId: string;
  processId: string;
  kind: "primary" | "backup";
  /** Share of the person's time this process takes, in percent (primary only). */
  allocation: number;
}

export interface Holiday {
  date: ISODate;
  name: string;
}

export interface Availability {
  id: string;
  employeeId: string;
  type: "LEAVE" | "COMP_OFF";
  from: ISODate;
  to: ISODate;
  status: "approved" | "pending";
  note?: string;
}

export interface Settings {
  /** Calendar for people with no process assignment (pod leads). */
  defaultCalendar: CalendarRule;
  /** Mandatory limit on consecutive working days. */
  maxConsecutiveWork: number;
}

export interface AppData {
  pods: Pod[];
  brands: Brand[];
  processes: Process[];
  employees: Employee[];
  assignments: Assignment[];
  holidays: Holiday[];
  availability: Availability[];
  settings: Settings;
}

export interface Cell {
  status: Status;
  /** Processes this person is covering on this day (backup duty). */
  coverFor?: string[];
  /** A manager decision. Regeneration keeps locked cells untouched. */
  locked?: boolean;
}

export interface LogEntry {
  at: string; // ISO timestamp
  text: string;
}

export interface Roster {
  month: Month;
  state: "draft" | "published";
  generatedAt?: string;
  publishedAt?: string;
  cells: Record<string, Record<ISODate, Cell>>;
  /** What changed, newest last. Shown so a published roster's changes are visible. */
  log?: LogEntry[];
  /** Fingerprint of the setup this roster was built from. A mismatch means setup changed since. */
  basedOn?: string;
}

export type Severity = "error" | "warning" | "info";
/** mandatory = blocks publishing. preference = shown, never blocks. */
export type Tier = "mandatory" | "preference";

export type IssueCode =
  | "NO_COVERAGE"
  | "UNDERSTAFFED"
  | "WEEKLY_OFF_SHORTFALL"
  | "MAX_CONSECUTIVE"
  | "AVAILABILITY_CONFLICT"
  | "COVER_NOT_WORKING"
  | "COVER_OVERLOAD"
  | "UNTRAINED_COVER"
  | "IDLE_WORK"
  | "PREFERENCE_MISSED"
  | "COMP_OFF_OWED"
  | "OVERALLOCATED"
  | "NO_PRIMARY_STAFF"
  | "IMPOSSIBLE_REQUIREMENT"
  | "SINGLE_POINT_OF_FAILURE"
  | "BROKEN_REFERENCE";

export interface Issue {
  id: string;
  code: IssueCode;
  severity: Severity;
  tier: Tier;
  message: string;
  detail: string[];
  date?: ISODate;
  employeeId?: string;
  processId?: string;
  brandId?: string;
}

export interface CellEdit {
  employeeId: string;
  date: ISODate;
  cell: Cell;
}
