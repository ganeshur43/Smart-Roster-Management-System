import { describe, expect, it } from "vitest";
import { generateRoster } from "./generate";
import type {
  Assignment,
  BrandProcess,
  CalendarRule,
  Employee,
  RosterInput,
} from "./types";

function sampleInput(): RosterInput {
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
  const processNames = ["Customer Support", "Abandoned Cart", "Retention", "NDR"];
  const processes: BrandProcess[] = [];
  const assignments: Assignment[] = [];
  const pools = (brand: number, index: number): number[] => {
    if (brand <= 20) return [brand];
    const groups: Record<number, number[][]> = {
      21: [[21, 22], [21], [22], [21]],
      22: [[23], [24], [23], [24]],
      23: [[25], [26], [27], [25]],
      24: [[28], [29], [28, 29], [29]],
      25: [[30], [32], [31], [30]],
    };
    return groups[brand][index];
  };
  const calendars: CalendarRule[] = [
    "ALL_DAYS",
    "EXCEPT_HOLIDAYS",
    "EXCEPT_SUNDAYS_AND_HOLIDAYS",
  ];
  for (let brandNumber = 1; brandNumber <= 25; brandNumber += 1) {
    for (let processIndex = 0; processIndex < processNames.length; processIndex += 1) {
      const id = `bp-${String(brandNumber).padStart(2, "0")}-${processIndex + 1}`;
      const selectedEmployees = pools(brandNumber, processIndex);
      processes.push({
        id,
        brandId: `brand-${String(brandNumber).padStart(2, "0")}`,
        brandName: `Brand ${String(brandNumber).padStart(2, "0")}`,
        processName: processNames[processIndex],
        calendar:
          brandNumber === 1 && processIndex === 0
            ? "ALL_DAYS"
            : calendars[(brandNumber - 1 + processIndex) % calendars.length],
        minimumStaff: brandNumber === 25 && processIndex === 3 ? 2 : 1,
        weekdayOverrides: {},
        workloadUnits: 2,
        shift: {
          start: processIndex * 240 + 360,
          end: processIndex * 240 + 600,
        },
        ...(brandNumber === 25 && processIndex === 3
          ? { activeFrom: "2027-01-15" }
          : {}),
      });
      for (const employeeNumber of selectedEmployees) {
        assignments.push({
          employeeId: `emp-${String(employeeNumber).padStart(2, "0")}`,
          processId: id,
          role: "primary",
        });
      }
      if (brandNumber === 1 && [0, 1, 3].includes(processIndex)) {
        assignments.push({ employeeId: "emp-31", processId: id, role: "backup" });
      } else if (brandNumber === 1 && processIndex === 2) {
        assignments.push(
          { employeeId: "emp-30", processId: id, role: "backup" },
          { employeeId: "emp-32", processId: id, role: "backup" },
        );
      } else if (brandNumber > 1 && brandNumber <= 20 && processIndex === 0) {
        const employeeNumber = 20 + ((brandNumber + 8) % 12) + 1;
        assignments.push({
          employeeId: `emp-${String(employeeNumber).padStart(2, "0")}`,
          processId: id,
          role: "backup",
        });
      }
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
        startDate: "2027-01-12",
        endDate: "2027-01-14",
        kind: "planned",
        status: "pending",
      },
    ],
    holidays: [
      { date: "2027-01-01", name: "New Year's Day" },
      { date: "2027-01-18", name: "Company Recharge Day" },
    ],
  };
}

describe("32-person sample roster", () => {
  it("generates a month within five seconds and keeps deliberate demand gaps visible", () => {
    const started = performance.now();
    const roster = generateRoster(sampleInput());
    const elapsed = performance.now() - started;
    expect(roster.entries).toHaveLength(32 * 31);
    expect(elapsed).toBeLessThan(5_000);
    expect(
      roster.conflicts.some(
        (conflict) =>
          conflict.processId === "bp-25-4" &&
          conflict.date === "2027-01-15" &&
          conflict.reason.includes("1 of 2"),
      ),
    ).toBe(true);
  });
});
