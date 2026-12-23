import { describe, expect, it } from "vitest";
import { buildGuardedInsert } from "./write-batch";

describe("conditional roster batch writes", () => {
  it("binds rows behind the exact compare-and-swap version and unique write nonce", () => {
    const statement = buildGuardedInsert({
      table: "roster_entries",
      columns: ["id", "roster_id", "employee_id", "date", "status", "locked", "comp_off_earned"],
      rows: [
        ["entry-1", "roster-1", "emp-1", "2027-01-01", "work", 0, 0],
        ["entry-2", "roster-1", "emp-2", "2027-01-01", "off", 0, 0],
      ],
      guard: { rosterId: "roster-1", version: 3, nonce: "write-uuid" },
    });
    expect(statement).not.toBeNull();
    expect(statement?.sql).toContain("FROM (VALUES (?, ?, ?, ?, ?, ?, ?), (?, ?, ?, ?, ?, ?, ?))");
    expect(statement?.sql).toContain(
      "id = ? AND version = ? AND status = 'draft' AND updated_at = ?",
    );
    expect(statement?.sql).not.toContain("UNION");
    expect(statement?.values).toEqual([
      "entry-1",
      "roster-1",
      "emp-1",
      "2027-01-01",
      "work",
      0,
      0,
      "entry-2",
      "roster-1",
      "emp-2",
      "2027-01-01",
      "off",
      0,
      0,
      "roster-1",
      3,
      "write-uuid",
    ]);
  });

  it("does not construct a write statement for an empty chunk", () => {
    expect(
      buildGuardedInsert({
        table: "roster_entry_processes",
        columns: ["roster_entry_id", "brand_process_id"],
        rows: [],
        guard: { rosterId: "roster-1", version: 1, nonce: "write-uuid" },
      }),
    ).toBeNull();
  });

  it("keeps a full-month entry chunk below D1's 100-bind and five-SELECT-term limits", () => {
    const rows = Array.from({ length: 12 }, (_, index) => [
      `entry-${index}`,
      "roster-1",
      `emp-${index}`,
      "2027-01-01",
      "off",
      0,
      0,
    ]);
    const statement = buildGuardedInsert({
      table: "roster_entries",
      columns: ["id", "roster_id", "employee_id", "date", "status", "locked", "comp_off_earned"],
      rows,
      guard: { rosterId: "roster-1", version: 2, nonce: "write-uuid" },
    });
    expect(statement?.values.length).toBe(87);
    expect(statement?.sql).not.toContain("UNION");
    expect(statement?.sql.match(/\), \(/g)).toHaveLength(11);
    expect(statement?.sql.length).toBeLessThan(100_000);
  });

  it("keeps a process-coverage chunk below D1's bind limit without compound SELECTs", () => {
    const rows = Array.from({ length: 40 }, (_, index) => [
      `entry-${index}`,
      `process-${index}`,
    ]);
    const statement = buildGuardedInsert({
      table: "roster_entry_processes",
      columns: ["roster_entry_id", "brand_process_id"],
      rows,
      guard: { rosterId: "roster-1", version: 2, nonce: "write-uuid" },
    });
    expect(statement?.values).toHaveLength(83);
    expect(statement?.sql).not.toContain("UNION");
    expect(statement?.sql.match(/\), \(/g)).toHaveLength(39);
  });
});
