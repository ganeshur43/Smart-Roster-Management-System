import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { z } from "zod";
import {
  assignments,
  brandProcesses,
  brands,
  employees,
  holidays,
  leaves,
  pods,
  processes,
  rosterEntries,
  rosterEntryProcesses,
  rosters,
  users,
  weekdayMinimums,
} from "../src/db/schema";
import { monthDates } from "../src/engine/calendar";
import type {
  Assignment,
  BrandProcess,
  Employee,
  Holiday,
  Leave,
  RosterEntry,
  RosterInput,
  Weekday,
} from "../src/engine/types";
import type { WorkerEnv } from "./types";

const calendarSchema = z.enum([
  "ALL_DAYS",
  "EXCEPT_HOLIDAYS",
  "EXCEPT_SUNDAYS_AND_HOLIDAYS",
]);
const roleSchema = z.enum(["primary", "backup"]);
const entryStatusSchema = z.enum(["work", "off", "leave", "unassigned"]);
const leaveKindSchema = z.enum(["planned", "comp_off"]);
const leaveStatusSchema = z.enum(["pending", "approved"]);
const weekDays: Weekday[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function readOrThrow<T>(schema: z.ZodType<T>, value: unknown, name: string): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new Error(`Invalid stored ${name}: ${parsed.error.issues[0]?.message}`);
  }
  return parsed.data;
}

function shiftDate(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function getDatabase(env: WorkerEnv) {
  return drizzle(env.DB);
}

export async function loadRosterInput(
  env: WorkerEnv,
  month: string,
): Promise<{
  input: RosterInput;
  rosterId: string | null;
  version: number;
  status: string | null;
  entries: RosterEntry[];
}> {
  const db = getDatabase(env);
  const [employeesRows, processRows, assignmentRows, leavesRows, holidayRows, roster] =
    await Promise.all([
      db.select().from(employees).where(eq(employees.active, true)),
      db
        .select({
          id: brandProcesses.id,
          brandId: brands.id,
          brandName: brands.name,
          processName: processes.name,
          calendar: brandProcesses.operatingCalendar,
          minimumStaff: brandProcesses.minimumStaff,
          workloadUnits: brandProcesses.workloadUnits,
          shiftStart: brandProcesses.shiftStart,
          shiftEnd: brandProcesses.shiftEnd,
          activeFrom: brandProcesses.activeFrom,
          activeTo: brandProcesses.activeTo,
        })
        .from(brandProcesses)
        .innerJoin(brands, eq(brandProcesses.brandId, brands.id))
        .innerJoin(processes, eq(brandProcesses.processId, processes.id))
        .where(eq(brands.active, true)),
      db
        .select({
          employeeId: assignments.employeeId,
          processId: assignments.brandProcessId,
          role: assignments.role,
        })
        .from(assignments),
      db.select().from(leaves),
      db.select().from(holidays),
      db.select().from(rosters).where(eq(rosters.month, month)).get(),
    ]);

  const employeeValues: Employee[] = employeesRows.map((row) => ({
    id: row.id,
    name: row.name,
    podId: row.podId,
    preferredWeeklyOff: readOrThrow(
      z.enum(["sun", "mon", "tue", "wed", "thu", "fri", "sat"]),
      row.preferredWeeklyOff,
      "preferred weekday",
    ),
    maxConsecutiveDays: row.maxConsecutiveDays,
    dailyCapacity: row.dailyCapacity,
    active: row.active,
  }));
  const overrideRows = await db.select().from(weekdayMinimums);
  const overrideMap = new Map<string, Partial<Record<Weekday, number>>>();
  for (const row of overrideRows) {
    const weekday = weekDays[row.weekday];
    if (!weekday) throw new Error(`Invalid weekday value stored: ${row.weekday}.`);
    const values = overrideMap.get(row.brandProcessId) ?? {};
    values[weekday] = row.minimumStaff;
    overrideMap.set(row.brandProcessId, values);
  }
  const processValues: BrandProcess[] = processRows.map((row) => ({
    id: row.id,
    brandId: row.brandId,
    brandName: row.brandName,
    processName: row.processName,
    calendar: readOrThrow(calendarSchema, row.calendar, "operating calendar"),
    minimumStaff: row.minimumStaff,
    weekdayOverrides: overrideMap.get(row.id) ?? {},
    workloadUnits: row.workloadUnits,
    shift: { start: row.shiftStart, end: row.shiftEnd },
    ...(row.activeFrom ? { activeFrom: row.activeFrom } : {}),
    ...(row.activeTo ? { activeTo: row.activeTo } : {}),
  }));
  const assignmentValues: Assignment[] = assignmentRows.map((row) => ({
    employeeId: row.employeeId,
    processId: row.processId,
    role: readOrThrow(roleSchema, row.role, "assignment role"),
  }));
  const leaveValues: Leave[] = leavesRows.map((row) => ({
    employeeId: row.employeeId,
    startDate: row.startDate,
    endDate: row.endDate,
    kind: readOrThrow(leaveKindSchema, row.kind, "leave kind"),
    status: readOrThrow(leaveStatusSchema, row.status, "leave status"),
  }));
  const holidayValues: Holiday[] = holidayRows.map((row) => ({
    date: row.date,
    name: row.name,
  }));

  const dates = monthDates(month);
  const first = dates[0];
  const last = dates[dates.length - 1];
  const dayRows = await db
    .select()
    .from(rosterEntries)
    .where(and(gte(rosterEntries.date, shiftDate(first, -7)), lte(rosterEntries.date, shiftDate(last, 7))));
  const entryIds = dayRows.map((row) => row.id);
  const processLinks = (
    await Promise.all(
      Array.from({ length: Math.ceil(entryIds.length / 80) }, (_, index) =>
        db
          .select()
          .from(rosterEntryProcesses)
          .where(inArray(rosterEntryProcesses.rosterEntryId, entryIds.slice(index * 80, index * 80 + 80))),
      ),
    )
  ).flat();
  const linksByEntry = new Map<string, string[]>();
  for (const link of processLinks) {
    linksByEntry.set(link.rosterEntryId, [
      ...(linksByEntry.get(link.rosterEntryId) ?? []),
      link.brandProcessId,
    ]);
  }
  const allEntries: RosterEntry[] = dayRows.map((row) => ({
    employeeId: row.employeeId,
    date: row.date,
    status: readOrThrow(entryStatusSchema, row.status, "roster status"),
    processIds: linksByEntry.get(row.id) ?? [],
    locked: row.locked,
    compOffEarned: row.compOffEarned,
  }));
  const currentEntries = roster
    ? allEntries.filter((entry) => entry.date.startsWith(month))
    : [];
  const contextEntries = allEntries.filter((entry) => !entry.date.startsWith(month));
  const input: RosterInput = {
    month,
    employees: employeeValues,
    processes: processValues,
    assignments: assignmentValues,
    leaves: leaveValues,
    holidays: holidayValues,
    lockedEntries: currentEntries.filter((entry) => entry.locked),
    contextEntries,
  };
  return {
    input,
    rosterId: roster?.id ?? null,
    version: roster?.version ?? 0,
    status: roster?.status ?? null,
    entries: currentEntries,
  };
}

export async function loadMasterData(env: WorkerEnv) {
  const db = getDatabase(env);
  const [
    podRows,
    employeeRows,
    brandRows,
    processRows,
    brandProcessRows,
    assignmentRows,
    leaveRows,
    holidayRows,
    userRows,
    weekdayMinimumRows,
  ] = await Promise.all([
    db.select().from(pods),
    db.select().from(employees),
    db.select().from(brands),
    db.select().from(processes),
    db.select().from(brandProcesses),
    db.select().from(assignments),
    db.select().from(leaves),
    db.select().from(holidays),
    db.select().from(users),
    db.select().from(weekdayMinimums),
  ]);
  return {
    pods: podRows,
    employees: employeeRows,
    brands: brandRows,
    processes: processRows,
    brandProcesses: brandProcessRows,
    assignments: assignmentRows,
    leaves: leaveRows,
    holidays: holidayRows,
    users: userRows,
    weekdayMinimums: weekdayMinimumRows,
  };
}
