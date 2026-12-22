import { describe, expect, it } from "vitest";
import { generateRoster } from "./generate";
import { rankBackups } from "./recommend";
import type {
  Assignment,
  BrandProcess,
  Employee,
  RosterInput,
} from "./types";

const process = (
  id: string,
  options: Partial<BrandProcess> = {},
): BrandProcess => ({
  id,
  brandId: "brand-1",
  brandName: "Acme",
  processName: "Support",
  calendar: "ALL_DAYS",
  minimumStaff: 1,
  weekdayOverrides: {},
  workloadUnits: 2,
  shift: { start: 9 * 60, end: 17 * 60 },
  ...options,
});

const employee = (id: string, capacity = 8): Employee => ({
  id,
  name: id,
  podId: "pod-1",
  preferredWeeklyOff: "mon",
  maxConsecutiveDays: 6,
  dailyCapacity: capacity,
  active: true,
});

const assignment = (
  employeeId: string,
  processId: string,
  role: Assignment["role"] = "primary",
): Assignment => ({ employeeId, processId, role });

function input(
  employees: Employee[],
  processes: BrandProcess[],
  assignments: Assignment[],
  overrides: Partial<RosterInput> = {},
): RosterInput {
  return {
    month: "2026-05",
    employees,
    processes,
    assignments,
    leaves: [],
    holidays: [],
    ...overrides,
  };
}

describe("deterministic roster engine", () => {
  it("covers a single owner on three days of leave with an eligible backup", () => {
    const roster = generateRoster(
      input(
        [employee("priya"), employee("backup")],
        [process("support")],
        [
          assignment("priya", "support"),
          assignment("backup", "support", "backup"),
        ],
        {
          leaves: [
            {
              employeeId: "priya",
              startDate: "2026-05-12",
              endDate: "2026-05-14",
              kind: "planned",
              status: "approved",
            },
          ],
        },
      ),
    );
    expect(
      roster.entries.find(
        (entry) => entry.employeeId === "priya" && entry.date === "2026-05-12",
      )?.status,
    ).toBe("leave");
    for (const date of ["2026-05-12", "2026-05-13", "2026-05-14"]) {
      expect(
        roster.entries.find(
          (entry) => entry.employeeId === "backup" && entry.date === date,
        )?.processIds,
      ).toContain("support");
    }
    expect(roster.conflicts.filter((conflict) => conflict.severity === "hard")).toEqual([]);
  });

  it("leaves a visible coverage gap when a sole owner has leave and no backup", () => {
    const roster = generateRoster(
      input(
        [employee("priya")],
        [process("support")],
        [assignment("priya", "support")],
        {
          leaves: [
            {
              employeeId: "priya",
              startDate: "2026-05-12",
              endDate: "2026-05-14",
              kind: "planned",
              status: "approved",
            },
          ],
        },
      ),
    );
    expect(
      roster.conflicts.filter(
        (conflict) =>
          conflict.date >= "2026-05-12" &&
          conflict.date <= "2026-05-14" &&
          conflict.reason.includes("0 of 1"),
      ),
    ).toHaveLength(3);
    expect(
      roster.entries.find(
        (entry) => entry.employeeId === "priya" && entry.date === "2026-05-12",
      )?.processIds,
    ).toEqual([]);
  });

  it("keeps multi-staff coverage distinct when one of three employees is absent", () => {
    const team = [employee("one"), employee("two"), employee("three")];
    const roster = generateRoster(
      input(
        team,
        [process("support", { minimumStaff: 2 })],
        team.map((person) => assignment(person.id, "support")),
        {
          leaves: [
            {
              employeeId: "three",
              startDate: "2026-05-12",
              endDate: "2026-05-12",
              kind: "planned",
              status: "approved",
            },
          ],
        },
      ),
    );
    const coverage = roster.entries.filter(
      (entry) =>
        entry.date === "2026-05-12" &&
        entry.status === "work" &&
        entry.processIds.includes("support"),
    );
    expect(new Set(coverage.map((entry) => entry.employeeId)).size).toBe(2);
    expect(roster.conflicts.some((conflict) => conflict.date === "2026-05-12")).toBe(
      false,
    );
  });

  it("applies each holiday calendar rule and awards comp-off for holiday work", () => {
    const processes = [
      process("all", { calendar: "ALL_DAYS" }),
      process("holiday-excluded", { calendar: "EXCEPT_HOLIDAYS" }),
      process("sunday-holiday-excluded", {
        calendar: "EXCEPT_SUNDAYS_AND_HOLIDAYS",
      }),
    ];
    const team = processes.map((_, index) => ({
      ...employee(`person-${index}`),
      preferredWeeklyOff: "tue" as const,
    }));
    const roster = generateRoster(
      input(
        team,
        processes,
        processes.map((item, index) =>
          assignment(team[index].id, item.id),
        ),
        { holidays: [{ date: "2026-05-04", name: "Company Day" }] },
      ),
    );
    const working = roster.entries.filter(
      (entry) => entry.date === "2026-05-04" && entry.status === "work",
    );
    expect(working.map((entry) => entry.processIds)).toContainEqual(["all"]);
    expect(working.every((entry) => entry.compOffEarned)).toBe(true);
    expect(
      roster.conflicts.some(
        (conflict) => conflict.date === "2026-05-04" && conflict.processId !== "all",
      ),
    ).toBe(false);
  });

  it("does not use a backup whose workload exceeds daily capacity", () => {
    const roster = generateRoster(
      input(
        [employee("owner"), employee("small-capacity", 1)],
        [process("support", { workloadUnits: 2 })],
        [
          assignment("owner", "support"),
          assignment("small-capacity", "support", "backup"),
        ],
        {
          leaves: [
            {
              employeeId: "owner",
              startDate: "2026-05-12",
              endDate: "2026-05-12",
              kind: "planned",
              status: "approved",
            },
          ],
        },
      ),
    );
    expect(
      roster.entries.find(
        (entry) => entry.employeeId === "small-capacity" && entry.date === "2026-05-12",
      )?.processIds,
    ).toEqual([]);
    expect(
      roster.conflicts.some(
        (conflict) =>
          conflict.date === "2026-05-12" &&
          conflict.processId === "support" &&
          conflict.severity === "hard",
      ),
    ).toBe(true);
  });

  it("preserves locked entries exactly", () => {
    const locked = {
      employeeId: "owner",
      date: "2026-05-12",
      status: "off" as const,
      processIds: [],
      locked: true,
      compOffEarned: false,
    };
    const roster = generateRoster(
      input(
        [employee("owner"), employee("backup")],
        [process("support")],
        [
          assignment("owner", "support"),
          assignment("backup", "support", "backup"),
        ],
        { lockedEntries: [locked] },
      ),
    );
    expect(
      roster.entries.find(
        (entry) => entry.employeeId === "owner" && entry.date === "2026-05-12",
      ),
    ).toEqual(locked);
    expect(
      roster.entries.find(
        (entry) => entry.employeeId === "backup" && entry.date === "2026-05-12",
      )?.processIds,
    ).toContain("support");
  });

  it("honors the consecutive-work limit across a month boundary", () => {
    const person = { ...employee("owner"), maxConsecutiveDays: 2 };
    const processDefinition = process("support");
    const roster = generateRoster(
      input(
        [person, employee("backup")],
        [processDefinition],
        [
          assignment("owner", "support"),
          assignment("backup", "support", "backup"),
        ],
        {
          contextEntries: [
            {
              employeeId: "owner",
              date: "2026-04-29",
              status: "work",
              processIds: ["support"],
              locked: false,
              compOffEarned: false,
            },
            {
              employeeId: "owner",
              date: "2026-04-30",
              status: "work",
              processIds: ["support"],
              locked: false,
              compOffEarned: false,
            },
          ],
        },
      ),
    );
    expect(
      roster.entries.find(
        (entry) => entry.employeeId === "owner" && entry.date === "2026-05-01",
      )?.status,
    ).not.toBe("work");
    expect(
      roster.conflicts.some(
        (conflict) =>
          conflict.employeeId === "owner" && conflict.date === "2026-05-01",
      ),
    ).toBe(false);
  });

  it("ranks backups and explains eligibility and capacity", () => {
    const recommendations = rankBackups({
      date: "2026-05-12",
      process: process("support"),
      processes: [process("support")],
      employees: [employee("available"), employee("on-leave")],
      assignments: [
        assignment("available", "support", "backup"),
        assignment("on-leave", "support", "backup"),
      ],
      leaves: [
        {
          employeeId: "on-leave",
          startDate: "2026-05-12",
          endDate: "2026-05-12",
          kind: "planned",
          status: "approved",
        },
      ],
      entries: [
        {
          employeeId: "available",
          date: "2026-05-12",
          status: "unassigned",
          processIds: [],
          locked: false,
          compOffEarned: false,
        },
        {
          employeeId: "available",
          date: "2026-05-13",
          status: "off",
          processIds: [],
          locked: false,
          compOffEarned: false,
        },
        {
          employeeId: "on-leave",
          date: "2026-05-12",
          status: "off",
          processIds: [],
          locked: false,
          compOffEarned: false,
        },
      ],
    });
    expect(recommendations[0].employeeId).toBe("available");
    expect(recommendations[0].eligible).toBe(true);
    expect(recommendations[1].ruleBreaks).toContain("Approved leave blocks work.");
  });
});
