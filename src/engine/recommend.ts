import { overlaps } from "./calendar";
import type {
  Assignment,
  BackupRecommendation,
  BrandProcess,
  Employee,
  Leave,
  RosterEntry,
} from "./types";

export function rankBackups(input: {
  date: string;
  process: BrandProcess;
  processes: BrandProcess[];
  employees: Employee[];
  assignments: Assignment[];
  leaves: Leave[];
  entries: RosterEntry[];
  SundayWorkCounts?: Record<string, number>;
}): BackupRecommendation[] {
  const { date, process, employees, assignments, leaves, entries } = input;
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
      const entry = entries.find(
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
      if (leave) ruleBreaks.push("Approved leave blocks work.");
      if (entry?.status === "off" || entry?.status === "leave") {
        ruleBreaks.push("Employee is scheduled off or on leave.");
      }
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
      if (freeCapacity >= process.workloadUnits && !leave) {
        reasons.push(`Free capacity: ${freeCapacity} workload units.`);
      }
      if (
        entry?.status !== "off" &&
        entry?.status !== "leave" &&
        !entry?.locked
      ) {
        reasons.push("No schedule lock or absence prevents assignment.");
      }
      reasons.push("Backup assignment makes this employee eligible.");
      if (ruleBreaks.length === 0) {
        reasons.push("No hard scheduling rule is broken.");
      }
      const fairnessScore = input.SundayWorkCounts?.[employee.id] ?? 0;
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
        a.employeeName.localeCompare(b.employeeName),
    );
}
