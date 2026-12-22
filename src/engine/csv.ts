import { compareText } from "./calendar";
import type { Employee, RosterEntry } from "./types";

export interface CsvProcess {
  id: string;
  brandName: string;
  processName: string;
}

function safeCell(value: string): string {
  const protectedValue = /^[\t\r\n ]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${protectedValue.replaceAll('"', '""')}"`;
}

export function rosterCsv(input: {
  entries: RosterEntry[];
  employees: Employee[];
  processes: CsvProcess[];
  pods: { id: string; name: string }[];
}): string {
  const employeeById = new Map(input.employees.map((employee) => [employee.id, employee]));
  const processById = new Map(input.processes.map((process) => [process.id, process]));
  const podById = new Map(input.pods.map((pod) => [pod.id, pod]));
  const lines = [
    [
      "Date",
      "Employee",
      "Email",
      "Pod",
      "Status",
      "Covered processes",
      "Locked",
      "Holiday comp-off earned",
    ],
  ];
  const sortedEntries = [...input.entries].sort(
    (a, b) => compareText(a.date, b.date) || compareText(a.employeeId, b.employeeId),
  );
  for (const entry of sortedEntries) {
    const employee = employeeById.get(entry.employeeId);
    const processNames = entry.processIds
      .map((id) => {
        const process = processById.get(id);
        return process ? `${process.brandName} / ${process.processName}` : id;
      })
      .join("; ");
    lines.push([
      entry.date,
      employee?.name ?? entry.employeeId,
      employee?.email ?? "",
      employee ? podById.get(employee.podId)?.name ?? employee.podId : "",
      entry.status,
      processNames,
      entry.locked ? "Yes" : "No",
      entry.compOffEarned ? "Yes" : "No",
    ]);
  }
  return lines.map((row) => row.map(safeCell).join(",")).join("\r\n");
}
