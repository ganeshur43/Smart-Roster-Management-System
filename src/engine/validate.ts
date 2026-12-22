import {
  compareText,
  minimumForDate,
  monthDates,
  operates,
  overlaps,
  weekKey,
} from "./calendar";
import type {
  Assignment,
  BrandProcess,
  Conflict,
  Employee,
  Leave,
  RosterEntry,
} from "./types";

export interface ValidationInput {
  month: string;
  employees: Employee[];
  processes: BrandProcess[];
  assignments: Assignment[];
  leaves: Leave[];
  holidays: { date: string; name: string }[];
  entries: RosterEntry[];
  contextEntries?: RosterEntry[];
}

function makeConflict(
  severity: Conflict["severity"],
  date: string,
  reason: string,
  suggestedFix: string,
  employee?: Employee,
  process?: BrandProcess,
): Conflict {
  return {
    severity,
    date,
    brandId: process?.brandId ?? null,
    brand: process?.brandName ?? null,
    processId: process?.id ?? null,
    process: process?.processName ?? null,
    employeeId: employee?.id ?? null,
    employee: employee?.name ?? null,
    reason,
    suggestedFix,
  };
}

export function validateRoster(input: ValidationInput): Conflict[] {
  const { employees, processes, assignments, leaves, holidays } = input;
  const processById = new Map(processes.map((process) => [process.id, process]));
  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
  const entries = [...(input.contextEntries ?? []), ...input.entries];
  const byEmployeeDate = new Map<string, RosterEntry>();
  const conflicts: Conflict[] = [];

  for (const entry of entries) {
    const key = `${entry.employeeId}|${entry.date}`;
    if (byEmployeeDate.has(key)) {
      conflicts.push(
        makeConflict(
          "hard",
          entry.date,
          `Duplicate roster entry for employee ${entry.employeeId}.`,
          "Keep one roster entry for this employee and date.",
          employeeById.get(entry.employeeId),
        ),
      );
    }
    byEmployeeDate.set(key, entry);
    const employee = employeeById.get(entry.employeeId);
    if (!employee) {
      conflicts.push(
        makeConflict(
          "hard",
          entry.date,
          `Roster entry references unknown employee ${entry.employeeId}.`,
          "Restore the employee record or remove the invalid entry.",
        ),
      );
      continue;
    }
    if (entry.status !== "work" && entry.processIds.length > 0) {
      conflicts.push(
        makeConflict(
          "hard",
          entry.date,
          `${employee.name} has process coverage while marked ${entry.status}.`,
          "Mark the employee as working or remove process coverage.",
          employee,
        ),
      );
    }
    if (entry.status === "work" && entry.processIds.length === 0) {
      conflicts.push(
        makeConflict(
          "warning",
          entry.date,
          `${employee.name} is marked working without process coverage.`,
          "Assign an eligible process or mark the employee off.",
          employee,
        ),
      );
    }
    let workload = 0;
    const shifts: BrandProcess[] = [];
    for (const processId of entry.processIds) {
      const process = processById.get(processId);
      if (!process) {
        conflicts.push(
          makeConflict(
            "hard",
            entry.date,
            `Roster entry references unknown process ${processId}.`,
            "Restore the process or remove the invalid coverage.",
            employee,
          ),
        );
        continue;
      }
      const eligible = assignments.some(
        (assignment) =>
          assignment.employeeId === employee.id &&
          assignment.processId === processId,
      );
      if (!eligible) {
        conflicts.push(
          makeConflict(
            "hard",
            entry.date,
            `${employee.name} is not assigned to ${process.brandName} / ${process.processName}.`,
            "Assign the employee as a primary or backup, or choose an eligible employee.",
            employee,
            process,
          ),
        );
      }
      const onLeave = leaves.some(
        (leave) =>
          leave.employeeId === employee.id &&
          leave.status === "approved" &&
          leave.startDate <= entry.date &&
          leave.endDate >= entry.date,
      );
      if (onLeave) {
        conflicts.push(
          makeConflict(
            "hard",
            entry.date,
            `${employee.name} is working during approved leave.`,
            "Keep approved leave immutable and assign an eligible backup.",
            employee,
            process,
          ),
        );
      }
      if (!operates(process, entry.date, holidays)) {
        conflicts.push(
          makeConflict(
            "hard",
            entry.date,
            `${process.brandName} / ${process.processName} is not operating on this date.`,
            "Remove coverage or correct the process operating calendar.",
            employee,
            process,
          ),
        );
      }
      if (shifts.some((shift) => overlaps(shift.shift, process.shift))) {
        conflicts.push(
          makeConflict(
            "hard",
            entry.date,
            `${employee.name} has overlapping process shifts.`,
            "Move one process to a non-overlapping shift or another eligible employee.",
            employee,
            process,
          ),
        );
      }
      shifts.push(process);
      workload += process.workloadUnits;
    }
    if (workload > employee.dailyCapacity) {
      conflicts.push(
        makeConflict(
          "hard",
          entry.date,
          `${employee.name} has ${workload} workload units against a daily capacity of ${employee.dailyCapacity}.`,
          "Move coverage to a free backup or reduce the assigned workload.",
          employee,
        ),
      );
    }
  }

  for (const employee of employees.filter((item) => item.active)) {
    for (const date of monthDates(input.month)) {
      if (!byEmployeeDate.has(`${employee.id}|${date}`)) {
        conflicts.push(
          makeConflict(
            "hard",
            date,
            `${employee.name} has no roster entry for this date.`,
            "Restore the roster cell or regenerate the affected date.",
            employee,
          ),
        );
      }
    }
  }

  for (const date of monthDates(input.month)) {
    for (const process of processes) {
      if (!operates(process, date, holidays)) continue;
      const required = minimumForDate(process, date);
      const covered = new Set(
        entries
          .filter(
            (entry) =>
              entry.date === date &&
              entry.status === "work" &&
              entry.processIds.includes(process.id) &&
              !leaves.some(
                (leave) =>
                  leave.employeeId === entry.employeeId &&
                  leave.status === "approved" &&
                  leave.startDate <= date &&
                  leave.endDate >= date,
              ),
          )
          .map((entry) => entry.employeeId),
      );
      if (covered.size < required) {
        conflicts.push(
          makeConflict(
            "hard",
            date,
            `${process.brandName} / ${process.processName} has ${covered.size} of ${required} distinct employees.`,
            "Assign eligible, available employees; add a backup if no eligible employee is free.",
            undefined,
            process,
          ),
        );
      }
    }
  }

  const byEmployee = new Map<string, RosterEntry[]>();
  for (const entry of entries) {
    const current = byEmployee.get(entry.employeeId) ?? [];
    current.push(entry);
    byEmployee.set(entry.employeeId, current);
  }
  for (const [employeeId, employeeEntries] of byEmployee) {
    const employee = employeeById.get(employeeId);
    if (!employee) continue;
    const sorted = [...employeeEntries].sort((a, b) => compareText(a.date, b.date));
    let streak = 0;
    let previousDay: string | null = null;
    const weeks = new Map<string, RosterEntry[]>();
    for (const entry of sorted) {
      const week = weekKey(entry.date);
      const weekEntries = weeks.get(week) ?? [];
      weekEntries.push(entry);
      weeks.set(week, weekEntries);
      const prior = previousDay
        ? new Date(`${previousDay}T00:00:00.000Z`)
        : null;
      const current = new Date(`${entry.date}T00:00:00.000Z`);
      const contiguous =
        prior !== null && current.getTime() - prior.getTime() === 86_400_000;
      streak = entry.status === "work" ? (contiguous ? streak + 1 : 1) : 0;
      if (streak > employee.maxConsecutiveDays) {
        conflicts.push(
          makeConflict(
            "hard",
            entry.date,
            `${employee.name} exceeds the ${employee.maxConsecutiveDays}-day consecutive-work limit.`,
            "Move an eligible shift to a backup and provide a day off.",
            employee,
          ),
        );
      }
      previousDay = entry.date;
    }
    for (const [week, weekEntries] of weeks) {
      const dates = new Set(weekEntries.map((entry) => entry.date));
      if (dates.size === 7 && !weekEntries.some((entry) => entry.status !== "work")) {
        conflicts.push(
          makeConflict(
            "hard",
            week,
            `${employee.name} has no weekly off during the week starting ${week}.`,
            "Move one shift to an eligible backup to create a weekly off.",
            employee,
          ),
        );
      }
    }
  }
  return conflicts;
}
