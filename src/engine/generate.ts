import {
  minimumForDate,
  compareText,
  monthDates,
  operates,
  overlaps,
  weekday,
  weekKey,
} from "./calendar";
import { validateRoster } from "./validate";
import type {
  Assignment,
  BrandProcess,
  Employee,
  RosterEntry,
  RosterInput,
  RosterResult,
} from "./types";

function isOnApprovedLeave(
  employeeId: string,
  date: string,
  input: RosterInput,
): boolean {
  return input.leaves.some(
    (leave) =>
      leave.employeeId === employeeId &&
      leave.status === "approved" &&
      leave.startDate <= date &&
      leave.endDate >= date,
  );
}

function canCover(
  employee: Employee,
  process: BrandProcess,
  date: string,
  entry: RosterEntry,
  input: RosterInput,
  processById: Map<string, BrandProcess>,
  streakBefore: Map<string, number>,
): boolean {
  if (!employee.active || isOnApprovedLeave(employee.id, date, input)) return false;
  if (entry.locked && !entry.processIds.includes(process.id)) return false;
  if (entry.status === "leave") return false;
  if (entry.status === "off") return false;
  const existingProcesses = entry.processIds
    .map((id) => processById.get(id))
    .filter((item): item is BrandProcess => item !== undefined);
  if (existingProcesses.some((item) => overlaps(item.shift, process.shift))) return false;
  const workload = existingProcesses.reduce((sum, item) => sum + item.workloadUnits, 0);
  if (workload + process.workloadUnits > employee.dailyCapacity) return false;
  return (streakBefore.get(`${employee.id}|${date}`) ?? 0) < employee.maxConsecutiveDays;
}

function weekOffs(input: RosterInput, dates: string[]): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  const activeEmployees = input.employees.filter((employee) => employee.active);
  const employeesById = new Map(activeEmployees.map((employee) => [employee.id, employee]));
  const processesById = new Map(input.processes.map((process) => [process.id, process]));
  const assignmentsByProcess = new Map<string, Assignment[]>();
  const processesByEmployee = new Map<string, BrandProcess[]>();
  const primaryCounts = new Map<string, number>();
  const totalCounts = new Map<string, number>();
  for (const assignment of input.assignments) {
    assignmentsByProcess.set(assignment.processId, [
      ...(assignmentsByProcess.get(assignment.processId) ?? []),
      assignment,
    ]);
    const process = processesById.get(assignment.processId);
    if (process && employeesById.has(assignment.employeeId)) {
      const current = processesByEmployee.get(assignment.employeeId) ?? [];
      if (!current.some((item) => item.id === process.id)) {
        current.push(process);
        processesByEmployee.set(assignment.employeeId, current);
      }
    }
    totalCounts.set(
      assignment.employeeId,
      (totalCounts.get(assignment.employeeId) ?? 0) + 1,
    );
    if (assignment.role === "primary") {
      primaryCounts.set(
        assignment.employeeId,
        (primaryCounts.get(assignment.employeeId) ?? 0) + 1,
      );
    }
  }
  const lockedByEmployeeDate = new Map(
    (input.lockedEntries ?? []).map((entry) => [
      `${entry.employeeId}|${entry.date}`,
      entry,
    ]),
  );
  const operatingByDate = new Map<string, Set<string>>();
  const eligibleByDateProcess = new Map<string, Set<string>>();
  for (const date of dates) {
    const operatingProcesses = input.processes.filter((process) =>
      operates(process, date, input.holidays),
    );
    operatingByDate.set(
      date,
      new Set(operatingProcesses.map((process) => process.id)),
    );
    for (const process of operatingProcesses) {
      const eligible = new Set<string>();
      for (const assignment of assignmentsByProcess.get(process.id) ?? []) {
        const employee = employeesById.get(assignment.employeeId);
        if (!employee || isOnApprovedLeave(employee.id, date, input)) continue;
        const locked = lockedByEmployeeDate.get(`${employee.id}|${date}`);
        if (locked?.status === "off" || locked?.status === "leave") continue;
        if (employee.dailyCapacity < process.workloadUnits) continue;
        eligible.add(employee.id);
      }
      eligibleByDateProcess.set(`${date}|${process.id}`, eligible);
    }
  }
  const datesByWeek = new Map<string, string[]>();
  for (const date of dates) {
    const key = weekKey(date);
    datesByWeek.set(key, [...(datesByWeek.get(key) ?? []), date]);
  }

  const constrainedEmployees = [...activeEmployees].sort((a, b) => {
    const score = (employee: Employee) =>
      (primaryCounts.get(employee.id) ?? 0) * 2 +
      (totalCounts.get(employee.id) ?? 0);
    return score(a) - score(b) || compareText(a.id, b.id);
  });
  const sundayOffCount = new Map<string, number>();
  const selectedOffByDate = new Map<string, Set<string>>();
  for (const [week, weekDates] of datesByWeek) {
    const alreadyOffInContext = new Set(
      (input.contextEntries ?? [])
        .filter(
          (entry) =>
            weekKey(entry.date) === week &&
            (entry.status === "off" || entry.status === "leave"),
        )
        .map((entry) => entry.employeeId),
    );
    for (const employee of constrainedEmployees) {
      if (alreadyOffInContext.has(employee.id)) continue;
      const employeeProcesses = processesByEmployee.get(employee.id) ?? [];
      const hasFixedOff = weekDates.some((date) => {
        const locked = lockedByEmployeeDate.get(`${employee.id}|${date}`);
        return (
          isOnApprovedLeave(employee.id, date, input) ||
          locked?.status === "off" ||
          locked?.status === "leave" ||
          !employeeProcesses.some((process) =>
            operatingByDate.get(date)?.has(process.id),
          )
        );
      });
      if (hasFixedOff) continue;

      const candidates = weekDates.filter((date) => {
        const locked = lockedByEmployeeDate.get(`${employee.id}|${date}`);
        return (
          !locked?.locked &&
          !isOnApprovedLeave(employee.id, date, input) &&
          employeeProcesses.some((process) =>
            operatingByDate.get(date)?.has(process.id),
          )
        );
      });
      if (candidates.length === 0) continue;
      const scored = candidates.map((date) => {
        let shortage = 0;
        const selectedForDate = selectedOffByDate.get(date);
        for (const process of employeeProcesses) {
          if (!operatingByDate.get(date)?.has(process.id)) continue;
          const eligible = eligibleByDateProcess.get(`${date}|${process.id}`);
          if (!eligible) continue;
          const required = minimumForDate(process, date);
          let eligibleCount = eligible.size;
          if (eligible.has(employee.id)) eligibleCount -= 1;
          for (const selectedEmployeeId of selectedForDate ?? []) {
            if (eligible.has(selectedEmployeeId)) eligibleCount -= 1;
          }
          shortage += Math.max(0, required - eligibleCount);
        }
        const isPreferred = weekday(date) === employee.preferredWeeklyOff;
        const sundayPenalty =
          weekday(date) === "sun"
            ? sundayOffCount.get(employee.id) ?? 0
            : 0;
        return { date, shortage, preferred: isPreferred ? 0 : 1, sundayPenalty };
      });
      scored.sort(
        (a, b) =>
          a.shortage - b.shortage ||
          a.preferred - b.preferred ||
          a.sundayPenalty - b.sundayPenalty ||
          compareText(a.date, b.date),
      );
      const chosen = scored[0].date;
      const employeesOff = result.get(chosen) ?? new Set<string>();
      employeesOff.add(employee.id);
      result.set(chosen, employeesOff);
      selectedOffByDate.set(chosen, employeesOff);
      if (weekday(chosen) === "sun") {
        sundayOffCount.set(employee.id, (sundayOffCount.get(employee.id) ?? 0) + 1);
      }
    }
  }
  return result;
}

export function generateRoster(input: RosterInput): RosterResult {
  const dates = monthDates(input.month);
  const employees = [...input.employees].filter((employee) => employee.active);
  const processById = new Map(input.processes.map((process) => [process.id, process]));
  const employeeById = new Map(employees.map((employee) => [employee.id, employee]));
  const assignmentsByProcess = new Map<string, Assignment[]>();
  const assignmentCounts = new Map<string, number>();
  for (const assignment of input.assignments) {
    assignmentsByProcess.set(assignment.processId, [
      ...(assignmentsByProcess.get(assignment.processId) ?? []),
      assignment,
    ]);
    assignmentCounts.set(
      assignment.processId,
      (assignmentCounts.get(assignment.processId) ?? 0) + 1,
    );
  }
  const dayProcesses = new Map(
    dates.map((date) => [
      date,
      input.processes
        .filter((process) => operates(process, date, input.holidays))
        .sort(
          (a, b) =>
            (assignmentCounts.get(a.id) ?? 0) -
              (assignmentCounts.get(b.id) ?? 0) ||
            compareText(a.brandId, b.brandId) ||
            compareText(a.id, b.id),
        ),
    ]),
  );
  const entryMap = new Map<string, RosterEntry>();
  const keyOf = (employeeId: string, date: string) => `${employeeId}|${date}`;
  const lockedEntries = new Map(
    (input.lockedEntries ?? []).map((entry) => [keyOf(entry.employeeId, entry.date), entry]),
  );
  const offs = weekOffs(input, dates);

  for (const employee of employees) {
    for (const date of dates) {
      const key = keyOf(employee.id, date);
      const locked = lockedEntries.get(key);
      if (locked) {
        entryMap.set(key, { ...locked, processIds: [...locked.processIds] });
      } else if (isOnApprovedLeave(employee.id, date, input)) {
        entryMap.set(key, {
          employeeId: employee.id,
          date,
          status: "leave",
          processIds: [],
          locked: false,
          compOffEarned: false,
        });
      } else if (offs.get(date)?.has(employee.id)) {
        entryMap.set(key, {
          employeeId: employee.id,
          date,
          status: "off",
          processIds: [],
          locked: false,
          compOffEarned: false,
        });
      } else {
        entryMap.set(key, {
          employeeId: employee.id,
          date,
          status: "unassigned",
          processIds: [],
          locked: false,
          compOffEarned: false,
        });
      }
    }
  }

  const streakBefore = new Map<string, number>();
  const runningStreak = new Map<string, number>();
  for (const employee of employees) {
    let streak = 0;
    const contextDates = (input.contextEntries ?? [])
      .filter((entry) => entry.employeeId === employee.id)
      .sort((a, b) => compareText(a.date, b.date));
    for (const entry of contextDates) {
      streak = entry.status === "work" ? streak + 1 : 0;
    }
    runningStreak.set(employee.id, streak);
  }
  const sundayWorkCount = new Map<string, number>();
  for (const date of dates) {
    for (const employee of employees) {
      streakBefore.set(
        `${employee.id}|${date}`,
        runningStreak.get(employee.id) ?? 0,
      );
    }
    for (const process of dayProcesses.get(date) ?? []) {
      const required = minimumForDate(process, date);
      const current = new Set(
        employees
          .map((employee) => entryMap.get(keyOf(employee.id, date)))
          .filter(
            (entry): entry is RosterEntry =>
              entry?.status === "work" && entry.processIds.includes(process.id),
          )
          .map((entry) => entry.employeeId),
      );
      const candidates = (assignmentsByProcess.get(process.id) ?? [])
        .map((assignment) => ({
          assignment,
          employee: employeeById.get(assignment.employeeId),
        }))
        .filter(
          (item): item is { assignment: Assignment; employee: Employee } =>
            item.employee !== undefined && !current.has(item.employee.id),
        )
        .sort((a, b) => {
          const roleOrder =
            Number(a.assignment.role !== "primary") -
            Number(b.assignment.role !== "primary");
          const fairness =
            (sundayWorkCount.get(a.employee.id) ?? 0) -
            (sundayWorkCount.get(b.employee.id) ?? 0);
          return (
            roleOrder ||
            fairness ||
            a.employee.dailyCapacity - b.employee.dailyCapacity ||
            compareText(a.employee.id, b.employee.id)
          );
        });
      for (const candidate of candidates) {
        if (current.size >= required) break;
        const entry = entryMap.get(keyOf(candidate.employee.id, date));
        if (
          !entry ||
          !canCover(
            candidate.employee,
            process,
            date,
            entry,
            input,
            processById,
            streakBefore,
          )
        ) {
          continue;
        }
        entry.processIds.push(process.id);
        entry.status = "work";
        current.add(candidate.employee.id);
        if (
          candidate.assignment.role === "backup" &&
          new Date(`${date}T00:00:00.000Z`).getUTCDay() === 0
        ) {
          sundayWorkCount.set(
            candidate.employee.id,
            (sundayWorkCount.get(candidate.employee.id) ?? 0) + 1,
          );
        }
      }
      for (const employee of employees) {
        const entry = entryMap.get(keyOf(employee.id, date));
        runningStreak.set(
          employee.id,
          entry?.status === "work" ? (runningStreak.get(employee.id) ?? 0) + 1 : 0,
        );
      }
    }
  }

  for (const employee of employees) {
    for (const date of dates) {
      const entry = entryMap.get(keyOf(employee.id, date));
      if (!entry || entry.status !== "unassigned") continue;
      entry.status = "off";
    }
  }

  const initialEntries = [...entryMap.values()].sort(
    (a, b) => compareText(a.date, b.date) || compareText(a.employeeId, b.employeeId),
  );
  const entries = initialEntries;
  const holidayDates = new Set(input.holidays.map((holiday) => holiday.date));
  for (const entry of entries) {
    entry.compOffEarned = holidayDates.has(entry.date) && entry.status === "work";
  }
  const conflicts = validateRoster({ ...input, entries });
  return { month: input.month, entries, conflicts };
}
