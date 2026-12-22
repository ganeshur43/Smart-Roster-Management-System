import { minimumForDate, operates, weekKey } from "./calendar";
import { rankBackups } from "./recommend";
import { validateRoster } from "./validate";
import type {
  BackupRecommendation,
  BrandProcess,
  Conflict,
  Employee,
  RosterEntry,
  RosterInput,
} from "./types";

export interface BackupFixRequest {
  date: string;
  processId: string;
  employeeId: string;
}

export interface RosterDiff {
  before: RosterEntry[];
  after: RosterEntry[];
}

export interface RepairResult {
  entries: RosterEntry[];
  diff: RosterDiff;
  conflicts: Conflict[];
  recommendation: BackupRecommendation;
}

export class RepairError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RepairError";
  }
}

function isApprovedLeave(input: RosterInput, employeeId: string, date: string) {
  return input.leaves.some(
    (leave) =>
      leave.employeeId === employeeId &&
      leave.status === "approved" &&
      leave.startDate <= date &&
      leave.endDate >= date,
  );
}

function sundayWorkCounts(input: RosterInput, entries: RosterEntry[]) {
  return Object.fromEntries(
    input.employees.map((employee) => [
      employee.id,
      entries.filter(
        (entry) =>
          entry.employeeId === employee.id &&
          entry.status === "work" &&
          new Date(`${entry.date}T00:00:00.000Z`).getUTCDay() === 0,
      ).length,
    ]),
  );
}

function requireProcess(input: RosterInput, processId: string): BrandProcess {
  const process = input.processes.find((item) => item.id === processId);
  if (!process) throw new RepairError("The requested process no longer exists.");
  return process;
}

function requireEmployee(input: RosterInput, employeeId: string): Employee {
  const employee = input.employees.find((item) => item.id === employeeId);
  if (!employee) throw new RepairError("The proposed backup is not an active employee.");
  return employee;
}

export function recommendBackups(
  input: RosterInput,
  entries: RosterEntry[],
  date: string,
  processId: string,
): BackupRecommendation[] {
  const process = requireProcess(input, processId);
  return rankBackups({
    date,
    process,
    processes: input.processes,
    employees: input.employees,
    assignments: input.assignments,
    leaves: input.leaves,
    entries,
    contextEntries: input.contextEntries,
    sundayWorkCounts: sundayWorkCounts(input, [...entries, ...(input.contextEntries ?? [])]),
  });
}

export function applyBackupFix(
  input: RosterInput,
  entries: RosterEntry[],
  request: BackupFixRequest,
): RepairResult {
  const { date, processId, employeeId } = request;
  const process = requireProcess(input, processId);
  requireEmployee(input, employeeId);
  if (!operates(process, date, input.holidays)) {
    throw new RepairError("This process is not operating on the requested date.");
  }
  const assignment = input.assignments.find(
    (item) =>
      item.employeeId === employeeId &&
      item.processId === processId &&
      item.role === "backup",
  );
  if (!assignment) {
    throw new RepairError("Only an assigned backup can be applied as a backup fix.");
  }
  const covered = new Set(
    entries
      .filter(
        (entry) =>
          entry.date === date &&
          entry.status === "work" &&
          entry.processIds.includes(processId) &&
          !isApprovedLeave(input, entry.employeeId, date),
      )
      .map((entry) => entry.employeeId),
  );
  const minimum = minimumForDate(process, date);
  if (covered.size >= minimum) {
    throw new RepairError("Coverage already meets the current minimum for this process.");
  }

  const recommendation = recommendBackups(input, entries, date, processId).find(
    (item) => item.employeeId === employeeId,
  );
  if (!recommendation) throw new RepairError("No backup recommendation exists for this employee.");
  if (!recommendation.eligible) {
    throw new RepairError(
      recommendation.ruleBreaks.length > 0
        ? recommendation.ruleBreaks.join(" ")
        : "This backup is not currently eligible.",
    );
  }

  const currentEntry = entries.find(
    (entry) => entry.employeeId === employeeId && entry.date === date,
  );
  if (!currentEntry) throw new RepairError("The backup has no roster cell on this date.");
  const ownerEntries = entries.filter(
    (entry) =>
      entry.date === date &&
      entry.employeeId !== employeeId &&
      isApprovedLeave(input, entry.employeeId, date),
  );
  if (ownerEntries.some((entry) => entry.locked && entry.status === "work")) {
    throw new RepairError(
      "A locked cell conflicts with approved leave. Unlock and correct that cell manually before repairing coverage.",
    );
  }
  const holiday = input.holidays.some((item) => item.date === date);
  const before = entries.filter((entry) => entry.date === date);
  const replacements = new Map<string, RosterEntry>();
  for (const entry of ownerEntries) {
    replacements.set(entry.employeeId, {
      ...entry,
      status: "leave",
      processIds: [],
      compOffEarned: false,
    });
  }
  replacements.set(employeeId, {
    ...currentEntry,
    status: "work",
    processIds: [...new Set([...currentEntry.processIds, processId])],
    compOffEarned: holiday,
  });
  const updatedEntries = entries.map((entry) =>
    entry.date === date ? replacements.get(entry.employeeId) ?? entry : entry,
  );
  const after = updatedEntries.filter((entry) => entry.date === date);
  const conflicts = validateRoster({ ...input, entries: updatedEntries });
  return {
    entries: updatedEntries,
    diff: { before, after },
    conflicts,
    recommendation,
  };
}

export function affectedDatesForLeave(
  month: string,
  leave: { startDate: string; endDate: string },
): string[] {
  const first = `${month}-01`;
  const [yearText, monthText] = month.split("-");
  const lastDay = new Date(Date.UTC(Number(yearText), Number(monthText), 0)).getUTCDate();
  const last = `${month}-${String(lastDay).padStart(2, "0")}`;
  const start = leave.startDate < first ? first : leave.startDate;
  const end = leave.endDate > last ? last : leave.endDate;
  if (start > end) return [];
  const output: string[] = [];
  const cursor = new Date(`${start}T00:00:00.000Z`);
  while (cursor.toISOString().slice(0, 10) <= end) {
    output.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return output;
}

export function weekDatesForAffectedDate(date: string): string[] {
  const key = weekKey(date);
  const start = new Date(`${key}T00:00:00.000Z`);
  return Array.from({ length: 7 }, (_, index) => {
    const current = new Date(start);
    current.setUTCDate(current.getUTCDate() + index);
    return current.toISOString().slice(0, 10);
  });
}
