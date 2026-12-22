/// <reference lib="webworker" />

import { generateRoster } from "../engine/generate";
import { rankBackups } from "../engine/recommend";
import { validateRoster } from "../engine/validate";
import type { RosterEntry, RosterInput } from "../engine/types";

type WorkerRequest =
  | { id: string; operation: "generate"; input: RosterInput }
  | {
      id: string;
      operation: "validate";
      input: RosterInput;
      entries: RosterEntry[];
    }
  | {
      id: string;
      operation: "recommend";
      input: RosterInput;
      entries: RosterEntry[];
      date: string;
      processId: string;
    };

self.addEventListener("message", (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  try {
    if (request.operation === "generate") {
      self.postMessage({
        id: request.id,
        ok: true,
        result: generateRoster(request.input),
      });
      return;
    }
    if (request.operation === "validate") {
      self.postMessage({
        id: request.id,
        ok: true,
        result: validateRoster({
          ...request.input,
          entries: request.entries,
        }),
      });
      return;
    }
    const process = request.input.processes.find(
      (item) => item.id === request.processId,
    );
    if (!process) throw new Error("Process not found for backup recommendations.");
    const sundayWorkCounts = Object.fromEntries(
      request.input.employees.map((employee) => [
        employee.id,
        request.entries.filter(
          (entry) =>
            entry.employeeId === employee.id &&
            entry.status === "work" &&
            new Date(`${entry.date}T00:00:00.000Z`).getUTCDay() === 0,
        ).length,
      ]),
    );
    self.postMessage({
      id: request.id,
      ok: true,
      result: rankBackups({
        date: request.date,
        process,
        processes: request.input.processes,
        employees: request.input.employees,
        assignments: request.input.assignments,
        leaves: request.input.leaves,
        entries: request.entries.filter((entry) => entry.date === request.date),
        sundayWorkCounts,
      }),
    });
  } catch (error) {
    self.postMessage({
      id: request.id,
      ok: false,
      error: error instanceof Error ? error.message : "Scheduling worker failed.",
    });
  }
});
