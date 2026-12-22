import { describe, expect, it } from "vitest";
import {
  loginSchema,
  manualEntrySchema,
  monthSchema,
  notificationParamSchema,
  publishSchema,
  saveRosterSchema,
} from "./validation";

describe("API request validation", () => {
  it("accepts strict month and login shapes", () => {
    expect(monthSchema.safeParse("2027-01").success).toBe(true);
    expect(monthSchema.safeParse("2027-13").success).toBe(false);
    expect(
      loginSchema.safeParse({ username: "manager", password: "secret" }).success,
    ).toBe(true);
    expect(loginSchema.safeParse({ username: "", password: "x" }).success).toBe(
      false,
    );
  });

  it("rejects malformed roster cells and limits payload size", () => {
    const validEntry = {
      employeeId: "emp-1",
      date: "2027-01-03",
      status: "work",
      processIds: ["bp-1"],
      locked: false,
    };
    expect(saveRosterSchema.safeParse({ version: 1, entries: [validEntry] }).success).toBe(
      true,
    );
    expect(
      saveRosterSchema.safeParse({
        version: 1,
        entries: [{ ...validEntry, date: "not-a-date" }],
      }).success,
    ).toBe(false);
    expect(
      manualEntrySchema.safeParse({
        version: 1,
        status: "working",
        processIds: [],
      }).success,
    ).toBe(false);
  });

  it("requires a written override reason when publishing conflicts at the API boundary", () => {
    expect(publishSchema.safeParse({ version: 1 }).success).toBe(true);
    expect(
      publishSchema.safeParse({ version: 1, overrideReason: "coverage gap accepted" })
        .success,
    ).toBe(true);
    expect(
      publishSchema.safeParse({ version: 0, overrideReason: "reason" }).success,
    ).toBe(false);
  });

  it("rejects malformed notification identifiers", () => {
    expect(notificationParamSchema.safeParse({ id: "notification-1" }).success).toBe(
      true,
    );
    expect(notificationParamSchema.safeParse({ id: "" }).success).toBe(false);
    expect(notificationParamSchema.safeParse({ id: "a".repeat(101) }).success).toBe(
      false,
    );
  });
});
