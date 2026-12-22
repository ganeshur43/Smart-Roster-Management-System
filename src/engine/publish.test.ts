import { describe, expect, it } from "vitest";
import { assertPublishAllowed, PublishBlockedError } from "./publish";
import { validateRoster } from "./validate";
import type { Conflict, RosterEntry } from "./types";

const hardConflict: Conflict = {
  code: "missing_coverage",
  severity: "hard",
  date: "2027-01-01",
  brandId: "brand",
  brand: "Brand",
  processId: "support",
  process: "Support",
  employeeId: null,
  employee: null,
  reason: "Brand / Support has 0 of 1 distinct employees.",
  suggestedFix: "Assign an eligible backup.",
};

describe("server publish policy", () => {
  it("blocks hard conflicts without a written reason and allows an explicit manager override", () => {
    expect(() => assertPublishAllowed([hardConflict])).toThrow(
      "A written manager override reason is required",
    );
    expect(() => assertPublishAllowed([hardConflict], "Temporary approved gap")).not.toThrow();
    expect(() => assertPublishAllowed([], undefined)).not.toThrow();
  });

  it("never permits an approved-leave hard conflict even when an override reason is supplied", () => {
    const leaveWork: RosterEntry = {
      employeeId: "emp-1",
      date: "2027-01-01",
      status: "work",
      processIds: ["support"],
      locked: false,
      compOffEarned: false,
    };
    const conflicts = validateRoster({
      month: "2027-01",
      employees: [
        {
          id: "emp-1",
          name: "Priya",
          podId: "pod-1",
          preferredWeeklyOff: "mon",
          maxConsecutiveDays: 6,
          dailyCapacity: 8,
          active: true,
        },
      ],
      processes: [
        {
          id: "support",
          brandId: "brand",
          brandName: "Brand",
          processName: "Support",
          calendar: "ALL_DAYS",
          minimumStaff: 1,
          weekdayOverrides: {},
          workloadUnits: 1,
          shift: { start: 360, end: 600 },
        },
      ],
      assignments: [{ employeeId: "emp-1", processId: "support", role: "primary" }],
      leaves: [
        {
          employeeId: "emp-1",
          startDate: "2027-01-01",
          endDate: "2027-01-01",
          kind: "planned",
          status: "approved",
        },
      ],
      holidays: [],
      entries: [leaveWork],
    });
    expect(conflicts.some((conflict) => conflict.code === "approved_leave")).toBe(true);
    expect(() => assertPublishAllowed(conflicts, "Manager wants to override")).toThrow(
      PublishBlockedError,
    );
  });

  it("still blocks approved leave when the employee was deactivated and is absent from the active roster input", () => {
    const conflicts = validateRoster({
      month: "2027-01",
      employees: [],
      processes: [],
      assignments: [],
      leaves: [
        {
          employeeId: "inactive-emp",
          startDate: "2027-01-01",
          endDate: "2027-01-01",
          kind: "planned",
          status: "approved",
        },
      ],
      holidays: [],
      entries: [
        {
          employeeId: "inactive-emp",
          date: "2027-01-01",
          status: "work",
          processIds: ["retired-process"],
          locked: true,
          compOffEarned: false,
        },
      ],
    });
    expect(conflicts.some((conflict) => conflict.code === "approved_leave")).toBe(true);
    expect(() => assertPublishAllowed(conflicts, "Cannot override leave")).toThrow(
      "Approved leave cannot be overridden",
    );
  });
});
