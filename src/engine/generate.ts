import { minimumForDate, monthDates, operates, overlaps, weekKey } from "./calendar";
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
  entryMap: Map<string, RosterEntry>,
): boolean {
  if (!employee.active || isOnApprovedLeave(employee.id, date, input)) return false;
  if (entry.locked && !entry.processIds.includes(process.id)) return false;
  if (entry.status === "off" || entry.status === "leave") return false;
  const existingProcesses = entry.processIds
    .map((id) => processById.get(id))
    .filter((item): item is BrandProcess => item !== undefined);
  if (existingProcesses.some((item) => overlaps(item.shift, process.shift))) return false;
  const workload = existingProcesses.reduce((sum, item) => sum + item.workloadUnits, 0);
  if (workload + process.workloadUnits > employee.dailyCapacity) return false;
  let streak = 0;
  let cursor = new Date(`${date}T00:00:00.000Z`);
  while (true) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
    const previousDate = cursor.toISOString().slice(0, 10);
    const previousEntry =
      entryMap.get(`${employee.id}|${previousDate}`) ??
      input.contextEntries?.find(
        (item) => item.employeeId === employee.id && item.date === previousDate,
      );
    if (previousEntry?.status !== "work") break;
    streak += 1;
  }
  return streak < employee.maxConsecutiveDays;
}

function weekOffs(input: RosterInput, dates: string[]): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  const processes = new Map(input.processes.map((process) => [process.id, process]));
  const datesByWeek = new Map<string, string[]>();
  for (const date of dates) {
    const key = weekKey(date);
    datesByWeek.set(key, [...(datesByWeek.get(key) ?? []), date]);
  }

  const constrainedEmployees = [...input.employees].sort((a, b) => {
    const score = (employee: Employee) =>
      input.assignments.filter(
        (item) => item.employeeId === employee.id && item.role === "primary",
      ).length * 2 +
      input.assignments.filter((item) => item.employeeId === employee.id).length;
    return score(a) - score(b) || a.id.localeCompare(b.id);
  });
  const sundayOffCount = new Map<string, number>();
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
    const selectedOffDates = new Map<string, string>();
    for (const employee of constrainedEmployees) {
      if (alreadyOffInContext.has(employee.id)) continue;
      const employeeProcesses = input.assignments
        .filter((item) => item.employeeId === employee.id)
        .map((item) => processes.get(item.processId))
        .filter((item): item is BrandProcess => item !== undefined);
      const hasFixedOff = weekDates.some((date) => {
        const locked = input.lockedEntries?.find(
          (entry) => entry.employeeId === employee.id && entry.date === date,
        );
        return (
          isOnApprovedLeave(employee.id, date, input) ||
          locked?.status === "off" ||
          locked?.status === "leave" ||
          !employeeProcesses.some((process) => operates(process, date, input.holidays))
        );
      });
      if (hasFixedOff) continue;

      const candidates = weekDates.filter((date) => {
        const locked = input.lockedEntries?.find(
          (entry) => entry.employeeId === employee.id && entry.date === date,
        );
        return (
          !locked?.locked &&
          !isOnApprovedLeave(employee.id, date, input) &&
          employeeProcesses.some((process) => operates(process, date, input.holidays))
        );
      });
      if (candidates.length === 0) continue;
      const scored = candidates.map((date) => {
        let shortage = 0;
        for (const process of input.processes) {
          if (!operates(process, date, input.holidays)) continue;
          const required = minimumForDate(process, date);
          const eligibleCount = input.assignments
            .filter((assignment) => assignment.processId === process.id)
            .filter((assignment) => {
              const candidate = input.employees.find(
                (item) => item.id === assignment.employeeId,
              );
              if (!candidate || !candidate.active) return false;
              if (isOnApprovedLeave(candidate.id, date, input)) return false;
              if (
                selectedOffDates.get(candidate.id) === date ||
                candidate.id === employee.id
              ) {
                return false;
              }
              const locked = input.lockedEntries?.find(
                (entry) => entry.employeeId === candidate.id && entry.date === date,
              );
              return locked?.status !== "off" && locked?.status !== "leave";
            })
            .map((item) => item.employeeId)
            .filter((id, index, list) => list.indexOf(id) === index).length;
          shortage += Math.max(0, required - eligibleCount);
        }
        const isPreferred = new Date(`${date}T00:00:00.000Z`).getUTCDay() ===
          ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(
            employee.preferredWeeklyOff,
          );
        const sundayPenalty =
          new Date(`${date}T00:00:00.000Z`).getUTCDay() === 0
            ? sundayOffCount.get(employee.id) ?? 0
            : 0;
        return { date, shortage, preferred: isPreferred ? 0 : 1, sundayPenalty };
      });
      scored.sort(
        (a, b) =>
          a.shortage - b.shortage ||
          a.preferred - b.preferred ||
          a.sundayPenalty - b.sundayPenalty ||
          a.date.localeCompare(b.date),
      );
      const chosen = scored[0].date;
      selectedOffDates.set(employee.id, chosen);
      const employeesOff = result.get(chosen) ?? new Set<string>();
      employeesOff.add(employee.id);
      result.set(chosen, employeesOff);
      if (new Date(`${chosen}T00:00:00.000Z`).getUTCDay() === 0) {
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

  const sundayWorkCount = new Map<string, number>();
  for (const date of dates) {
    const dayProcesses = input.processes
      .filter((process) => operates(process, date, input.holidays))
      .sort((a, b) => {
        const eligibleCount = (process: BrandProcess) =>
          input.assignments.filter((item) => item.processId === process.id).length;
        return (
          eligibleCount(a) - eligibleCount(b) ||
          a.brandId.localeCompare(b.brandId) ||
          a.id.localeCompare(b.id)
        );
      });
    for (const process of dayProcesses) {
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
      const candidates = input.assignments
        .filter((assignment) => assignment.processId === process.id)
        .map((assignment) => ({
          assignment,
          employee: employees.find((item) => item.id === assignment.employeeId),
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
            a.employee.id.localeCompare(b.employee.id)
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
            entryMap,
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
    }
  }

  for (const employee of employees) {
    for (const date of dates) {
      const entry = entryMap.get(keyOf(employee.id, date));
      if (!entry || entry.status !== "unassigned") continue;
      entry.status = "off";
    }
  }

  const holidayDates = new Set(input.holidays.map((holiday) => holiday.date));
  const entries = [...entryMap.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.employeeId.localeCompare(b.employeeId),
  );
  for (const entry of entries) {
    entry.compOffEarned = holidayDates.has(entry.date) && entry.status === "work";
  }
  const conflicts = validateRoster({ ...input, entries });
  return { month: input.month, entries, conflicts };
}
