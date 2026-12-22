import { compareText, overlaps, weekKey } from "./calendar";
import type {
  Assignment,
  BackupRecommendation,
  BrandProcess,
  Employee,
  Leave,
  RosterEntry,
} from "./types";

function workStreakAround(
  employeeId: string,
  date: string,
  entries: RosterEntry[],
): { before: number; after: number } {
  const workDates = new Set(
    entries
      .filter((entry) => entry.employeeId === employeeId && entry.status === "work")
      .map((entry) => entry.date),
  );
  const before = new Date(`${date}T00:00:00.000Z`);
  const after = new Date(`${date}T00:00:00.000Z`);
  let beforeCount = 0;
  let afterCount = 0;
  while (true) {
    before.setUTCDate(before.getUTCDate() - 1);
    if (!workDates.has(before.toISOString().slice(0, 10))) break;
    beforeCount += 1;
  }
  while (true) {
    after.setUTCDate(after.getUTCDate() + 1);
    if (!workDates.has(after.toISOString().slice(0, 10))) break;
    afterCount += 1;
  }
  return { before: beforeCount, after: afterCount };
}

export function rankBackups(input: {
  date: string;
  process: BrandProcess;
  processes: BrandProcess[];
  employees: Employee[];
  assignments: Assignment[];
  leaves: Leave[];
  entries: RosterEntry[];
  contextEntries?: RosterEntry[];
  sundayWorkCounts?: Record<string, number>;
}): BackupRecommendation[] {
  const { date, process, employees, assignments, leaves, entries } = input;
  const allEntries = [...(input.contextEntries ?? []), ...entries];
  return assignments
    .filter(
      (assignment) =>
        assignment.processId === process.id && assignment.role === "backup",
    )
    .map((assignment) => {
      const employee = employees.find((item) => item.id === assignment.employeeId);
      if (!employee) return null;
      const reasons: string[] = [];
      const ruleBreaks: string[] = [];
      const leave = leaves.some(
        (item) =>
          item.employeeId === employee.id &&
          item.status === "approved" &&
          item.startDate <= date &&
          item.endDate >= date,
      );
      const entry = allEntries.find(
        (item) => item.employeeId === employee.id && item.date === date,
      );
      const alreadyCovers = entry?.processIds.includes(process.id) ?? false;
      const covered = entry?.processIds
        .map((id) => input.processes.find((item) => item.id === id))
        .filter(
          (coveredProcess): coveredProcess is BrandProcess =>
            coveredProcess !== undefined && coveredProcess.id !== process.id,
        ) ?? [];
      const usedCapacity = entry?.processIds.reduce(
        (sum, id) =>
          sum +
          (id === process.id
            ? 0
            : input.processes.find((item) => item.id === id)?.workloadUnits ?? 0),
        0,
      ) ?? 0;
      const freeCapacity = Math.max(0, employee.dailyCapacity - usedCapacity);
      if (!employee.active) ruleBreaks.push("Employee is inactive.");
      if (leave) ruleBreaks.push("Approved leave blocks work.");
      const alternateWeeklyOff = allEntries.find(
        (item) =>
          item.employeeId === employee.id &&
          item.date !== date &&
          weekKey(item.date) === weekKey(date) &&
          item.status !== "work",
      );
      if (entry?.status === "leave") {
        ruleBreaks.push("Employee is scheduled on approved or recorded leave.");
      } else if (entry?.status === "off" && !alternateWeeklyOff) {
        ruleBreaks.push("Would remove the employee's only weekly off.");
      } else if (entry?.status === "off" && alternateWeeklyOff) {
        reasons.push(`Weekly off remains on ${alternateWeeklyOff.date}.`);
      }
      if (alreadyCovers) ruleBreaks.push("Employee already covers this process.");
      if (!entry) ruleBreaks.push("No roster cell exists for this employee and date.");
      if (entry?.locked && !alreadyCovers) {
        ruleBreaks.push("Locked roster entry cannot be changed.");
      }
      if (freeCapacity < process.workloadUnits) {
        ruleBreaks.push("Insufficient remaining daily capacity.");
      }
      const collision = covered.some((coveredProcess) =>
        overlaps(process.shift, coveredProcess.shift),
      );
      if (collision) ruleBreaks.push("Shift overlaps existing coverage.");
      const streak = workStreakAround(employee.id, date, allEntries);
      if (
        streak.before + 1 + streak.after >
        employee.maxConsecutiveDays
      ) {
        ruleBreaks.push(
          `Would exceed the ${employee.maxConsecutiveDays}-day consecutive-work limit.`,
        );
      }
      if (freeCapacity >= process.workloadUnits && !leave) {
        reasons.push(`Free capacity: ${freeCapacity} workload units.`);
      }
      if (
        entry?.status !== "leave" &&
        !entry?.locked
      ) {
        reasons.push("No schedule lock or absence prevents assignment.");
      }
      reasons.push("Backup assignment makes this employee eligible.");
      if (ruleBreaks.length === 0) {
        reasons.push("No hard scheduling rule is broken.");
      }
      const fairnessScore = input.sundayWorkCounts?.[employee.id] ?? 0;
      if (fairnessScore <= 1) reasons.push("Sunday workload is relatively fair.");
      return {
        employeeId: employee.id,
        employeeName: employee.name,
        eligible: ruleBreaks.length === 0,
        freeCapacity,
        fairnessScore,
        ruleBreaks,
        reasons,
      } satisfies BackupRecommendation;
    })
    .filter((recommendation): recommendation is BackupRecommendation =>
      Boolean(recommendation),
    )
    .sort(
      (a, b) =>
        Number(b.eligible) - Number(a.eligible) ||
        a.fairnessScore - b.fairnessScore ||
        b.freeCapacity - a.freeCapacity ||
        compareText(a.employeeId, b.employeeId),
    );
}
