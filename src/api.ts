import type {
  Conflict,
  RosterEntry,
  RosterInput,
} from "./engine/types";

export interface SessionUser {
  id: string;
  username: string;
  displayName: string;
  role: "manager" | "pod_lead";
  employeeId: string | null;
  podId: string | null;
}

export interface MasterRow {
  id?: unknown;
  name?: unknown;
  email?: unknown;
  podId?: unknown;
  preferredWeeklyOff?: unknown;
  maxConsecutiveDays?: unknown;
  dailyCapacity?: unknown;
  active?: unknown;
  brandId?: unknown;
  processId?: unknown;
  operatingCalendar?: unknown;
  minimumStaff?: unknown;
  workloadUnits?: unknown;
  activeFrom?: unknown;
  activeTo?: unknown;
  employeeId?: unknown;
  brandProcessId?: unknown;
  role?: unknown;
  date?: unknown;
  startDate?: unknown;
  endDate?: unknown;
  kind?: unknown;
  status?: unknown;
  reason?: unknown;
  displayName?: unknown;
  username?: unknown;
  weekday?: unknown;
}
export interface MasterData {
  pods: MasterRow[];
  employees: MasterRow[];
  brands: MasterRow[];
  processes: MasterRow[];
  brandProcesses: MasterRow[];
  assignments: MasterRow[];
  leaves: MasterRow[];
  holidays: MasterRow[];
  users: MasterRow[];
  weekdayMinimums: MasterRow[];
}

export interface RosterState {
  month: string;
  rosterId: string | null;
  version: number;
  status: string | null;
  entries: RosterEntry[];
  conflicts: Conflict[];
}

export interface RosterInputState {
  month: string;
  rosterId: string | null;
  version: number;
  status: string | null;
  input: RosterInput;
  entries: RosterEntry[];
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(path, {
    ...options,
    headers,
    credentials: "same-origin",
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
        ? body.error
        : `Request failed (${response.status}).`;
    throw new Error(message);
  }
  return body as T;
}

export function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}
