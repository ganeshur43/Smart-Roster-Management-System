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
  ConflictCode,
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
  code: ConflictCode,
  date: string,
  reason: string,
  suggestedFix: string,
  employee?: Employee,
  process?: BrandProcess,
): Conflict {
  return {
    severity,
    code,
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
          "duplicate_entry",
          entry.date,
          `Duplicate roster entry for employee ${entry.employeeId}.`,
          "Keep one roster entry for this employee and date.",
          employeeById.get(entry.employeeId),
        ),
      );
    }
    byEmployeeDate.set(key, entry);
    const onApprovedLeave = leaves.some(
      (leave) =>
        leave.employeeId === entry.employeeId &&
        leave.status === "approved" &&
        leave.startDate <= entry.date &&
        leave.endDate >= entry.date,
    );
    const employee = employeeById.get(entry.employeeId);
    if (!employee) {
      if (entry.status === "work" && onApprovedLeave) {
        conflicts.push(
          makeConflict(
            "hard",
            "approved_leave",
            entry.date,
            `Employee ${entry.employeeId} is working during approved leave.`,
            "Keep approved leave immutable and assign an eligible backup.",
            undefined,
          ),
        );
      }
      conflicts.push(
        makeConflict(
          "hard",
          "unknown_employee",
          entry.date,
          `Roster entry references unknown employee ${entry.employeeId}.`,
          "Restore the employee record or remove the invalid entry.",
        ),
      );
      continue;
    }
    if (!employee.active && entry.status === "work") {
      conflicts.push(
        makeConflict(
          "hard",
          "inactive_employee",
          entry.date,
          `${employee.name} is inactive but has a working roster entry.`,
          "Reassign coverage to an active, eligible employee.",
          employee,
        ),
      );
    }
    if (entry.status !== "work" && entry.processIds.length > 0) {
      conflicts.push(
        makeConflict(
          "hard",
          "invalid_status_coverage",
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
          "unassigned_work",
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
            "unknown_process",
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
            "ineligible_employee",
            entry.date,
            `${employee.name} is not assigned to ${process.brandName} / ${process.processName}.`,
            "Assign the employee as a primary or backup, or choose an eligible employee.",
            employee,
            process,
          ),
        );
      }
      if (onApprovedLeave) {
        conflicts.push(
          makeConflict(
            "hard",
            "approved_leave",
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
            "non_operating_process",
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
            "shift_overlap",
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
          "capacity_exceeded",
          entry.date,
          `${employee.name} has ${workload} workload units against a daily capacity of ${employee.dailyCapacity}.`,
          "Move coverage to a free backup or reduce the assigned workload.",
          employee,
        ),
      );
    }
  }

  const coverageByDateProcess = new Map<string, Set<string>>();
  const validAssignments = new Set(
    assignments.map((assignment) => `${assignment.employeeId}|${assignment.processId}`),
  );
  for (const entry of entries) {
    if (entry.status !== "work") continue;
    const employee = employeeById.get(entry.employeeId);
    if (
      !employee ||
      !employee.active ||
      leaves.some(
        (leave) =>
          leave.employeeId === employee.id &&
          leave.status === "approved" &&
          leave.startDate <= entry.date &&
          leave.endDate >= entry.date,
      )
    ) {
      continue;
    }
    const coveredProcesses = entry.processIds
      .map((processId) => processById.get(processId))
      .filter((process): process is BrandProcess => process !== undefined);
    const overloaded =
      coveredProcesses.reduce((sum, process) => sum + process.workloadUnits, 0) >
      employee.dailyCapacity;
    const hasOverlap = coveredProcesses.some((process, index) =>
      coveredProcesses
        .slice(0, index)
        .some((previous) => overlaps(previous.shift, process.shift)),
    );
    if (overloaded || hasOverlap) continue;
    for (const process of coveredProcesses) {
      if (
        !validAssignments.has(`${employee.id}|${process.id}`) ||
        !operates(process, entry.date, holidays)
      ) {
        continue;
      }
      const key = `${entry.date}|${process.id}`;
      const coveredEmployees = coverageByDateProcess.get(key) ?? new Set<string>();
      coveredEmployees.add(employee.id);
      coverageByDateProcess.set(key, coveredEmployees);
    }
  }

  for (const employee of employees.filter((item) => item.active)) {
    for (const date of monthDates(input.month)) {
      if (!byEmployeeDate.has(`${employee.id}|${date}`)) {
        conflicts.push(
          makeConflict(
            "hard",
            "missing_entry",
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
      const covered =
        coverageByDateProcess.get(`${date}|${process.id}`) ?? new Set<string>();
      if (covered.size < required) {
        conflicts.push(
          makeConflict(
            "hard",
            "missing_coverage",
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
            "consecutive_days",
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
            "weekly_off",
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
