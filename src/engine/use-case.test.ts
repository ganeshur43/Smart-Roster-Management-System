import { describe, expect, it } from "vitest";
import { generateRoster } from "./generate";
import { applyBackupFix, recommendBackups } from "./repair";
import type { BrandProcess, Employee, RosterInput } from "./types";

const employees: Employee[] = [
  {
    id: "priya",
    name: "Priya Sharma",
    podId: "pod-1",
    preferredWeeklyOff: "mon",
    maxConsecutiveDays: 6,
    dailyCapacity: 8,
    active: true,
  },
  {
    id: "backup-a",
    name: "Backup A",
    podId: "pod-1",
    preferredWeeklyOff: "sun",
    maxConsecutiveDays: 6,
    dailyCapacity: 8,
    active: true,
  },
  {
    id: "backup-b",
    name: "Backup B",
    podId: "pod-2",
    preferredWeeklyOff: "wed",
    maxConsecutiveDays: 6,
    dailyCapacity: 8,
    active: true,
  },
  {
    id: "backup-c",
    name: "Backup C",
    podId: "pod-2",
    preferredWeeklyOff: "thu",
    maxConsecutiveDays: 6,
    dailyCapacity: 8,
    active: true,
  },
];

const processes: BrandProcess[] = [
  { index: 0, id: "support", name: "Customer Support", start: 360 },
  { index: 1, id: "cart", name: "Abandoned Cart", start: 600 },
  { index: 2, id: "retention", name: "Retention", start: 840 },
  { index: 3, id: "ndr", name: "NDR", start: 1080 },
].map((item) => ({
  id: item.id,
  brandId: "brand-365",
  brandName: "Everyday Goods",
  processName: item.name,
  calendar: "ALL_DAYS",
  minimumStaff: 1,
  weekdayOverrides: {},
  workloadUnits: 2,
  shift: { start: item.start, end: item.start + 240 },
}));

const backups: Record<string, string[]> = {
  support: ["backup-a", "backup-b", "backup-c"],
  cart: ["backup-a", "backup-b", "backup-c"],
  retention: ["backup-b", "backup-c"],
  ndr: ["backup-a", "backup-b", "backup-c"],
};

function baseInput(): RosterInput {
  return {
    month: "2027-01",
    employees,
    processes,
    assignments: [
      ...processes.map((process) => ({
        employeeId: "priya",
        processId: process.id,
        role: "primary" as const,
      })),
      ...Object.entries(backups).flatMap(([processId, employeeIds]) =>
        employeeIds.map((employeeId) => ({
          employeeId,
          processId,
          role: "backup" as const,
        })),
      ),
    ],
    leaves: [
      {
        employeeId: "priya",
        startDate: "2027-01-12",
        endDate: "2027-01-14",
        kind: "planned",
        status: "pending",
      },
    ],
    holidays: [],
  };
}

describe("Priya single-owner leave workflow", () => {
  it("finds eligible backups and repairs only the three affected dates", () => {
    const pendingInput = baseInput();
    const beforeApproval = generateRoster(pendingInput).entries;
    const approvedInput: RosterInput = {
      ...pendingInput,
      leaves: pendingInput.leaves.map((leave) => ({ ...leave, status: "approved" })),
    };
    let entries = beforeApproval;
    let repairsApplied = 0;

    for (const date of ["2027-01-12", "2027-01-13", "2027-01-14"]) {
      for (const process of processes) {
        const alreadyCovered = new Set(
          entries
            .filter(
              (entry) =>
                entry.date === date &&
                entry.status === "work" &&
                entry.processIds.includes(process.id) &&
                !approvedInput.leaves.some(
                  (leave) =>
                    leave.employeeId === entry.employeeId &&
                    leave.status === "approved" &&
                    leave.startDate <= date &&
                    leave.endDate >= date,
                ),
            )
            .map((entry) => entry.employeeId),
        );
        if (alreadyCovered.size >= process.minimumStaff) continue;
        const recommendation = recommendBackups(
          approvedInput,
          entries,
          date,
          process.id,
        ).find((candidate) => candidate.eligible);
        if (!recommendation) {
          throw new Error(`No eligible backup for ${process.processName} on ${date}.`);
        }
        const previous = entries;
        const result = applyBackupFix(approvedInput, entries, {
          date,
          processId: process.id,
          employeeId: recommendation.employeeId,
        });
        entries = result.entries;
        repairsApplied += 1;
        expect(
          entries.filter((entry) => entry.date !== date),
        ).toEqual(previous.filter((entry) => entry.date !== date));
      }
      const ownerEntry = entries.find(
        (entry) => entry.employeeId === "priya" && entry.date === date,
      );
      expect(ownerEntry?.status).not.toBe("work");
      expect(ownerEntry?.processIds).toEqual([]);
      for (const process of processes) {
        expect(
          entries.some(
            (entry) =>
              entry.date === date &&
              entry.status === "work" &&
              entry.employeeId !== "priya" &&
              entry.processIds.includes(process.id),
          ),
        ).toBe(true);
      }
    }
    expect(repairsApplied).toBeGreaterThan(0);
  });
});
