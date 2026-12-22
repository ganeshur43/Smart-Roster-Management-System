import { describe, expect, it } from "vitest";
import { generateRoster } from "./generate";
import { applyBackupFix, recommendBackups, RepairError } from "./repair";
import type { BrandProcess, Employee, RosterInput } from "./types";

const employees: Employee[] = [
  {
    id: "priya",
    name: "Priya",
    podId: "pod-1",
    preferredWeeklyOff: "mon",
    maxConsecutiveDays: 6,
    dailyCapacity: 8,
    active: true,
  },
  {
    id: "backup",
    name: "Backup",
    podId: "pod-2",
    preferredWeeklyOff: "sun",
    maxConsecutiveDays: 6,
    dailyCapacity: 8,
    active: true,
  },
];
const process: BrandProcess = {
  id: "support",
  brandId: "brand",
  brandName: "Always On",
  processName: "Customer Support",
  calendar: "ALL_DAYS",
  minimumStaff: 1,
  weekdayOverrides: {},
  workloadUnits: 2,
  shift: { start: 360, end: 600 },
};

function rosterInput(status: "pending" | "approved" = "pending"): RosterInput {
  return {
    month: "2027-01",
    employees,
    processes: [process],
    assignments: [
      { employeeId: "priya", processId: "support", role: "primary" },
      { employeeId: "backup", processId: "support", role: "backup" },
    ],
    leaves: [
      {
        employeeId: "priya",
        startDate: "2027-01-12",
        endDate: "2027-01-14",
        kind: "planned",
        status,
      },
    ],
    holidays: [],
  };
}

describe("affected-date roster repair", () => {
  it("replaces a primary on approved leave, leaves other dates untouched, and returns a diff", () => {
    const before = generateRoster(rosterInput("pending")).entries;
    const input = rosterInput("approved");
    const recommendations = recommendBackups(input, before, "2027-01-12", "support");
    expect(recommendations[0].eligible).toBe(true);
    expect(recommendations[0].reasons).toContain(
      "No hard scheduling rule is broken.",
    );
    expect(recommendations[0].reasons.some((reason) => reason.includes("Free capacity"))).toBe(
      true,
    );
    expect(recommendations[0].reasons.some((reason) => reason.includes("fair"))).toBe(
      true,
    );

    const result = applyBackupFix(input, before, {
      date: "2027-01-12",
      processId: "support",
      employeeId: "backup",
    });
    expect(result.diff.before).toHaveLength(2);
    expect(result.diff.after.find((entry) => entry.employeeId === "priya")).toMatchObject({
      status: "leave",
      processIds: [],
    });
    expect(result.diff.after.find((entry) => entry.employeeId === "backup")?.processIds).toContain(
      "support",
    );
    expect(
      result.entries.filter((entry) => entry.date !== "2027-01-12"),
    ).toEqual(before.filter((entry) => entry.date !== "2027-01-12"));
    expect(
      result.conflicts.some(
        (conflict) =>
          conflict.date === "2027-01-12" &&
          conflict.processId === "support" &&
          conflict.severity === "hard",
      ),
    ).toBe(false);
  });

  it("explains an ineligible backup with an overloaded day", () => {
    const overloadedProcess = {
      ...process,
      workloadUnits: 9,
    };
    const input: RosterInput = {
      ...rosterInput("approved"),
      processes: [overloadedProcess],
      employees: employees.map((employee) => ({
        ...employee,
        dailyCapacity: employee.id === "backup" ? 4 : 10,
      })),
    };
    const entries = generateRoster({
      ...input,
      leaves: [],
    }).entries;
    const recommendations = recommendBackups(input, entries, "2027-01-12", "support");
    expect(recommendations[0].eligible).toBe(false);
    expect(recommendations[0].ruleBreaks).toContain(
      "Insufficient remaining daily capacity.",
    );
    expect(() =>
      applyBackupFix(input, entries, {
        date: "2027-01-12",
        processId: "support",
        employeeId: "backup",
      }),
    ).toThrow(RepairError);
  });
});
