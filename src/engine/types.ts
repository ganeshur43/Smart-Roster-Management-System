export type CalendarRule =
  | "ALL_DAYS"
  | "EXCEPT_HOLIDAYS"
  | "EXCEPT_SUNDAYS_AND_HOLIDAYS";

export type Weekday = "sun" | "mon" | "tue" | "wed" | "thu" | "fri" | "sat";
export type AssignmentRole = "primary" | "backup";
export type EntryStatus = "work" | "off" | "leave" | "unassigned";
export type ConflictSeverity = "hard" | "warning";
export type ConflictCode =
  | "duplicate_entry"
  | "unknown_employee"
  | "inactive_employee"
  | "invalid_status_coverage"
  | "unassigned_work"
  | "unknown_process"
  | "ineligible_employee"
  | "approved_leave"
  | "non_operating_process"
  | "shift_overlap"
  | "capacity_exceeded"
  | "missing_entry"
  | "missing_coverage"
  | "consecutive_days"
  | "weekly_off";

export interface Employee {
  id: string;
  name: string;
  email?: string;
  podId: string;
  preferredWeeklyOff: Weekday;
  maxConsecutiveDays: number;
  dailyCapacity: number;
  active: boolean;
}

export interface Shift {
  start: number;
  end: number;
}

export interface BrandProcess {
  id: string;
  brandId: string;
  brandName: string;
  processName: string;
  calendar: CalendarRule;
  minimumStaff: number;
  weekdayOverrides: Partial<Record<Weekday, number>>;
  workloadUnits: number;
  shift: Shift;
  activeFrom?: string;
  activeTo?: string;
}

export interface Assignment {
  employeeId: string;
  processId: string;
  role: AssignmentRole;
}

export interface Leave {
  employeeId: string;
  startDate: string;
  endDate: string;
  kind: "planned" | "comp_off";
  status: "pending" | "approved";
}

export interface Holiday {
  date: string;
  name: string;
}

export interface RosterEntry {
  employeeId: string;
  date: string;
  status: EntryStatus;
  processIds: string[];
  locked: boolean;
  compOffEarned: boolean;
}

export interface RosterInput {
  month: string;
  employees: Employee[];
  processes: BrandProcess[];
  assignments: Assignment[];
  leaves: Leave[];
  holidays: Holiday[];
  lockedEntries?: RosterEntry[];
  contextEntries?: RosterEntry[];
}

export interface Conflict {
  code: ConflictCode;
  severity: ConflictSeverity;
  date: string;
  brandId: string | null;
  brand: string | null;
  processId: string | null;
  process: string | null;
  employeeId: string | null;
  employee: string | null;
  reason: string;
  suggestedFix: string;
}

export interface RosterResult {
  month: string;
  entries: RosterEntry[];
  conflicts: Conflict[];
}

export interface BackupRecommendation {
  employeeId: string;
  employeeName: string;
  eligible: boolean;
  freeCapacity: number;
  fairnessScore: number;
  ruleBreaks: string[];
  reasons: string[];
}
