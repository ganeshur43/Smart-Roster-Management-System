import { describe, expect, it } from "vitest";
import { generateRoster } from "./generate";
import type {
  Assignment,
  BrandProcess,
  CalendarRule,
  Employee,
  RosterEntry,
  RosterInput,
} from "./types";

const processNames = ["Customer Support", "Abandoned Cart"];
const deliberateProcessId = "bp-25-2";
const calendars: CalendarRule[] = [
  "ALL_DAYS",
  "EXCEPT_HOLIDAYS",
  "EXCEPT_SUNDAYS_AND_HOLIDAYS",
];
const leaveDates = ["2027-01-12", "2027-01-13", "2027-01-14"];

function sampleInput(approvePriyaLeave: boolean): RosterInput {
  const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
  const employees: Employee[] = Array.from({ length: 32 }, (_, index) => {
    const number = index + 1;
    return {
      id: `emp-${String(number).padStart(2, "0")}`,
      name: number === 1 ? "Priya Sharma" : `Employee ${number}`,
      podId: `pod-${String(Math.floor(index / 8) + 1).padStart(2, "0")}`,
      preferredWeeklyOff: weekdays[(index * 3 + 1) % weekdays.length],
      maxConsecutiveDays: number % 7 === 0 ? 5 : 6,
      dailyCapacity: 8,
      active: true,
    };
  });
  const processes: BrandProcess[] = [];
  const assignments: Assignment[] = [];
  const primaryByProcess = new Map<string, string>();

  for (let brandNumber = 1; brandNumber <= 25; brandNumber += 1) {
    for (let processIndex = 0; processIndex < processNames.length; processIndex += 1) {
      const processId = `bp-${String(brandNumber).padStart(2, "0")}-${processIndex + 1}`;
      const ownerNumber =
        brandNumber <= 20
          ? brandNumber
          : 21 + (brandNumber - 21) * 2 + processIndex;
      const ownerId = `emp-${String(ownerNumber).padStart(2, "0")}`;
      const shift = processIndex === 0
        ? { start: 360, end: 840 }
        : { start: 840, end: 1320 };
      processes.push({
        id: processId,
        brandId: `brand-${String(brandNumber).padStart(2, "0")}`,
        brandName: `Brand ${String(brandNumber).padStart(2, "0")}`,
        processName: processNames[processIndex],
        calendar:
          (brandNumber === 1 && processIndex === 0) ||
          (brandNumber === 24 && processIndex === 1)
            ? "ALL_DAYS"
            : calendars[(brandNumber + processIndex) % calendars.length],
        minimumStaff: brandNumber === 25 && processIndex === 1 ? 2 : 1,
        weekdayOverrides: {},
        workloadUnits: 1,
        shift,
        ...(brandNumber === 25 && processIndex === 1
          ? { activeFrom: "2027-01-30" }
          : {}),
      });
      assignments.push({
        employeeId: ownerId,
        processId,
        role: "primary",
      });
      primaryByProcess.set(processId, ownerId);

      const oppositeShiftOwners = Array.from({ length: 10 }, (_, index) => {
        const primaryShiftIndex = index % 2;
        const employeeNumber = 21 + index;
        return {
          employeeNumber,
          primaryShiftIndex,
        };
      })
        .filter((employee) => employee.primaryShiftIndex !== processIndex)
        .map((employee) => `emp-${String(employee.employeeNumber).padStart(2, "0")}`);
      const backupIds = [
        "emp-31",
        "emp-32",
        ...oppositeShiftOwners,
      ].filter((employeeId, index, list) =>
        employeeId !== ownerId && list.indexOf(employeeId) === index,
      ).slice(0, 3);
      for (const employeeId of backupIds) {
        assignments.push({ employeeId, processId, role: "backup" });
      }
    }
  }

  const lockedEntries: RosterEntry[] = [];
  const deliberateOwner = primaryByProcess.get(deliberateProcessId)!;
  const deliberateBackups = assignments
    .filter((item) => item.processId === deliberateProcessId && item.role === "backup")
    .map((item) => item.employeeId);
  for (const [date, availableEmployee] of [
    ["2027-01-30", deliberateBackups[0]],
    ["2027-01-31", deliberateBackups[1]],
  ] as const) {
    for (const employeeId of [deliberateOwner, ...deliberateBackups]) {
      if (employeeId === availableEmployee) continue;
      lockedEntries.push({
        employeeId,
        date,
        status: "off",
        processIds: [],
        locked: true,
        compOffEarned: false,
      });
    }
  }

  return {
    month: "2027-01",
    employees,
    processes,
    assignments,
    leaves: [
      {
        employeeId: "emp-01",
        startDate: leaveDates[0],
        endDate: leaveDates[2],
        kind: "planned",
        status: approvePriyaLeave ? "approved" : "pending",
      },
    ],
    holidays: [
      { date: "2027-01-01", name: "New Year's Day" },
      { date: "2027-01-18", name: "Company Recharge Day" },
    ],
    lockedEntries,
  };
}

describe("January 2027 sample capacity and roster", () => {
  it("meets the two-conflict target, repairs Priya's three-day leave, and generates under five seconds", () => {
    const input = sampleInput(false);
    expect(input.processes).toHaveLength(50);
    expect(input.employees).toHaveLength(32);
    expect(input.employees.filter((employee) =>
      !input.assignments.some((assignment) =>
        assignment.employeeId === employee.id && assignment.role === "primary",
      ),
    )).toHaveLength(2);
    const started = performance.now();
    const roster = generateRoster(input);
    const elapsed = performance.now() - started;
    const hard = roster.conflicts.filter((conflict) => conflict.severity === "hard");
    console.info("sample-conflicts", JSON.stringify(hard.reduce<Record<string, number>>((counts, conflict) => {
      counts[conflict.code] = (counts[conflict.code] ?? 0) + 1;
      return counts;
    }, {})));
    expect(elapsed).toBeLessThan(5_000);
    expect(hard).toHaveLength(2);
    expect(hard.every((conflict) => conflict.processId === deliberateProcessId)).toBe(true);

    const approvedInput = sampleInput(true);
    const repaired = generateRoster(approvedInput);
    expect(
      repaired.entries.filter(
        (entry) => entry.employeeId === "emp-01" && leaveDates.includes(entry.date),
      ).every((entry) => entry.status === "leave" && entry.processIds.length === 0),
    ).toBe(true);
    expect(
      repaired.conflicts.filter(
        (conflict) => conflict.severity === "hard" && conflict.code === "missing_coverage",
      ),
    ).toHaveLength(2);
  });

  it("passes a quick January capacity check by shift", () => {
    const input = sampleInput(false);
    const availableUnitsByShift = new Map<string, number>();
    for (const employee of input.employees) {
      const primary = input.assignments
        .filter((assignment) =>
          assignment.employeeId === employee.id && assignment.role === "primary",
        )
        .map((assignment) => input.processes.find((process) => process.id === assignment.processId))
        .filter((process): process is BrandProcess => process !== undefined);
      for (const process of primary) {
        const key = `${process.shift.start}-${process.shift.end}`;
        availableUnitsByShift.set(key, (availableUnitsByShift.get(key) ?? 0) + employee.dailyCapacity);
      }
    }
    for (const shift of [{ start: 360, end: 840 }, { start: 840, end: 1320 }]) {
      const key = `${shift.start}-${shift.end}`;
      const demand = input.processes
        .filter((process) =>
          process.shift.start === shift.start && process.shift.end === shift.end,
        )
        .reduce((sum, process) => sum + process.workloadUnits, 0);
      expect(availableUnitsByShift.get(key) ?? 0).toBeGreaterThan(demand);
    }
  });
});
