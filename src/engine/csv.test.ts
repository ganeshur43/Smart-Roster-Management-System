import { describe, expect, it } from "vitest";
import { rosterCsv } from "./csv";

describe("roster CSV export", () => {
  it("escapes quotes and newlines and protects spreadsheet formulas", () => {
    const output = rosterCsv({
      employees: [
        {
          id: "emp-1",
          name: '=HYPERLINK("https://example.test")',
          email: "person@example.test",
          podId: "pod-1",
          preferredWeeklyOff: "sun",
          maxConsecutiveDays: 6,
          dailyCapacity: 8,
          active: true,
        },
      ],
      processes: [
        {
          id: "bp-1",
          brandName: 'Acme, "North"',
          processName: "Support\nEscalations",
        },
      ],
      pods: [{ id: "pod-1", name: "Pod 1" }],
      entries: [
        {
          employeeId: "emp-1",
          date: "2027-01-02",
          status: "work",
          processIds: ["bp-1"],
          locked: false,
          compOffEarned: false,
        },
      ],
    });
    expect(output).toContain(`"'=HYPERLINK(""https://example.test"")"`);
    expect(output).toContain('"Acme, ""North"" / Support\nEscalations"');
    expect(output.split("\r\n")).toHaveLength(2);
  });
});
