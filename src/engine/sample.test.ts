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
const processCountByBrand = (brand: number) => brand === 21 ? 3 : 2;
const deliberateProcessId = "bp-25-2";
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
  const ownersByProcess = new Map<string, number[]>();
  const calendars: CalendarRule[] = [
    "ALL_DAYS",
    "EXCEPT_HOLIDAYS",
    "EXCEPT_SUNDAYS_AND_HOLIDAYS",
  ];

  for (let brand = 1; brand <= 25; brand += 1) {
    for (let processIndex = 0; processIndex < processCountByBrand(brand); processIndex += 1) {
      let owners: number[];
      if (brand <= 20) owners = [brand];
      else if (brand === 21) owners = processIndex === 2 ? [21, 22] : [21 + processIndex];
      else owners = [21 + (brand - 22) * 2 + processIndex];
      const id = `bp-${String(brand).padStart(2, "0")}-${processIndex + 1}`;
      ownersByProcess.set(id, owners);
      const shiftIndex = processIndex % 2;
      const shift = shiftIndex === 0
        ? { start: 360, end: 840 }
        : { start: 840, end: 1320 };
      const deliberateGap = id === deliberateProcessId;
      processes.push({
        id,
        brandId: `brand-${String(brand).padStart(2, "0")}`,
        brandName: `Brand ${String(brand).padStart(2, "0")}`,
        processName: processNames[shiftIndex],
        calendar:
          (brand === 1 && processIndex === 0) ||
          (brand === 21 && processIndex === 1) ||
          deliberateGap
            ? "ALL_DAYS"
            : calendars[(brand + processIndex) % calendars.length],
        minimumStaff: deliberateGap ? 2 : 1,
        weekdayOverrides: {},
        workloadUnits: 1,
        shift,
        ...(deliberateGap
          ? { activeFrom: "2027-01-30", activeTo: "2027-01-31" }
          : {}),
      });
      for (const owner of owners) {
        assignments.push({
          employeeId: `emp-${String(owner).padStart(2, "0")}`,
          processId: id,
          role: "primary",
        });
      }
    }
  }

  const backupLoads = new Map(employees.map((employee) => [employee.id, 0]));
  for (const process of processes) {
    const processIndex = Number(process.id.slice(-1)) - 1;
    const owners = new Set(ownersByProcess.get(process.id));
    const oppositeShiftOwners = employees
      .filter((employee) => {
        const number = Number(employee.id.slice(-2));
        if (number < 21 || number > 30 || owners.has(number)) return false;
        const primaryShift = (number - 21) % 2;
        return primaryShift !== processIndex % 2;
      })
      .sort(
        (a, b) =>
          (backupLoads.get(a.id) ?? 0) - (backupLoads.get(b.id) ?? 0) ||
          a.id.localeCompare(b.id),
      )
      .map((employee) => employee.id);
    const candidates = [
      "emp-31",
      "emp-32",
      ...oppositeShiftOwners,
    ].filter((id) => !owners.has(Number(id.slice(-2))));
    const count = process.id === deliberateProcessId ? 2 : 3;
    for (const employeeId of candidates.slice(0, count)) {
      assignments.push({ employeeId, processId: process.id, role: "backup" });
      backupLoads.set(employeeId, (backupLoads.get(employeeId) ?? 0) + 1);
    }
  }

  const lockedEntries: RosterEntry[] = [];
  const deliberateOwners = new Set(ownersByProcess.get(deliberateProcessId));
  const deliberateBackups = assignments
    .filter((item) => item.processId === deliberateProcessId && item.role === "backup")
    .map((item) => Number(item.employeeId.slice(-2)));
  const eligibleStaff = [...deliberateOwners, ...deliberateBackups];
  for (const [date, available] of [
    ["2027-01-30", deliberateBackups[0]],
    ["2027-01-31", deliberateBackups[1]],
  ] as const) {
    for (const employeeNumber of eligibleStaff) {
      if (employeeNumber === available) continue;
      lockedEntries.push({
        employeeId: `emp-${String(employeeNumber).padStart(2, "0")}`,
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
    leaves: [{
      employeeId: "emp-01",
      startDate: leaveDates[0],
      endDate: leaveDates[2],
      kind: "planned",
      status: approvePriyaLeave ? "approved" : "pending",
    }],
    holidays: [
      { date: "2027-01-01", name: "New Year's Day" },
      { date: "2027-01-18", name: "Company Recharge Day" },
    ],
    lockedEntries,
  };
}

describe("January 2027 sample capacity and roster", () => {
  it("records the observed non-target conflict count and checks the five-second runtime budget", () => {
    const input = sampleInput(false);
    expect(input.processes).toHaveLength(51);
    expect(input.employees).toHaveLength(32);
    expect(input.employees.filter((employee) =>
      !input.assignments.some((assignment) =>
        assignment.employeeId === employee.id && assignment.role === "primary",
      ),
    ).map((employee) => employee.id)).toEqual([
      "emp-29",
      "emp-30",
      "emp-31",
      "emp-32",
    ]);
    const start = performance.now();
    const draft = generateRoster(input);
    const elapsed = performance.now() - start;
    expect(elapsed).toBeLessThan(5_000);
    expect(draft.conflicts.filter((conflict) => conflict.severity === "hard")).toHaveLength(610);
    expect(draft.conflicts.every((conflict) => conflict.code === "missing_coverage")).toBe(true);
    expect(
      draft.conflicts.filter((conflict) => conflict.processId === deliberateProcessId),
    ).toHaveLength(2);
  });

  it("checks available primary workload against daily demand by shift", () => {
    const input = sampleInput(false);
    const holidays = new Set(input.holidays.map((holiday) => holiday.date));
    const dates = Array.from({ length: 31 }, (_, index) =>
      `2027-01-${String(index + 1).padStart(2, "0")}`,
    );
    for (const shiftStart of [360, 840]) {
      const processSet = input.processes.filter(
        (process) => process.shift.start === shiftStart,
      );
      const primaryIds = new Set(
        input.assignments
          .filter((assignment) => assignment.role === "primary")
          .filter((assignment) =>
            processSet.some((process) => process.id === assignment.processId),
          )
          .map((assignment) => assignment.employeeId),
      );
      const requiredEmployeeDays = processSet.reduce((sum, process) => {
        const operatingDays = dates.filter((date) => {
          if (process.activeFrom && date < process.activeFrom) return false;
          if (process.activeTo && date > process.activeTo) return false;
          const sunday = new Date(`${date}T00:00:00.000Z`).getUTCDay() === 0;
          if (process.calendar === "EXCEPT_HOLIDAYS" && holidays.has(date)) return false;
          if (
            process.calendar === "EXCEPT_SUNDAYS_AND_HOLIDAYS" &&
            (sunday || holidays.has(date))
          ) {
            return false;
          }
          return true;
        }).length;
        return sum + operatingDays * process.minimumStaff;
      }, 0);
      const primaryAvailableEmployeeDays = primaryIds.size * Math.floor((31 * 6) / 7);
      expect(primaryAvailableEmployeeDays).toBeGreaterThanOrEqual(
        requiredEmployeeDays,
      );
    }
  });
});
