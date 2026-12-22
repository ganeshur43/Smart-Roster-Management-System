import { eq } from "drizzle-orm";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Context } from "hono";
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
  users,
  weekdayMinimums,
} from "../src/db/schema";
import type { AppVariables, WorkerEnv } from "./types";
import { getDatabase, loadMasterData } from "./repository";

type App = Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>;
type AppContext = Context<{ Bindings: WorkerEnv; Variables: AppVariables }>;

const weekDays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
const resourceSchema = z.enum([
  "pods",
  "employees",
  "brands",
  "processes",
  "brandProcesses",
  "assignments",
  "holidays",
  "leaves",
  "users",
]);
type Resource = z.infer<typeof resourceSchema>;
const routeParams = z.object({ resource: resourceSchema });
const idParams = z.object({
  resource: resourceSchema,
  id: z.string().min(1).max(200),
});
const rowSchema = z.object({ data: z.unknown() });

const schemas = {
  pods: z.object({ name: z.string().trim().min(1).max(120) }),
  employees: z.object({
    name: z.string().trim().min(1).max(120),
    email: z.string().email().max(254),
    podId: z.string().min(1).max(80),
    preferredWeeklyOff: z.enum(weekDays),
    maxConsecutiveDays: z.number().int().min(1).max(14),
    dailyCapacity: z.number().int().min(1).max(24),
    active: z.boolean(),
  }),
  brands: z.object({
    name: z.string().trim().min(1).max(120),
    active: z.boolean(),
  }),
  processes: z.object({ name: z.string().trim().min(1).max(120) }),
  brandProcesses: z
    .object({
      brandId: z.string().min(1).max(80),
      processId: z.string().min(1).max(80),
      operatingCalendar: z.enum([
        "ALL_DAYS",
        "EXCEPT_HOLIDAYS",
        "EXCEPT_SUNDAYS_AND_HOLIDAYS",
      ]),
      minimumStaff: z.number().int().min(1).max(100),
      workloadUnits: z.number().int().min(1).max(24),
      shiftStart: z.number().int().min(0).max(1439),
      shiftEnd: z.number().int().min(1).max(1440),
      activeFrom: z.string().date().nullable(),
      activeTo: z.string().date().nullable(),
      weekdayOverrides: z
        .partialRecord(z.enum(weekDays), z.number().int().min(0).max(100))
        .default(() => ({})),
    })
    .refine((value) => value.shiftEnd > value.shiftStart, {
      message: "Shift end must be later than shift start.",
      path: ["shiftEnd"],
    })
    .refine(
      (value) => !value.activeFrom || !value.activeTo || value.activeFrom <= value.activeTo,
      { message: "Active start date must be before end date.", path: ["activeTo"] },
    ),
  assignments: z.object({
    employeeId: z.string().min(1).max(80),
    brandProcessId: z.string().min(1).max(80),
    role: z.enum(["primary", "backup"]),
  }),
  holidays: z.object({
    date: z.string().date(),
    name: z.string().trim().min(1).max(120),
  }),
  leaves: z
    .object({
      employeeId: z.string().min(1).max(80),
      startDate: z.string().date(),
      endDate: z.string().date(),
      kind: z.enum(["planned", "comp_off"]),
      status: z.enum(["pending", "approved"]),
      reason: z.string().trim().min(1).max(1000),
    })
    .refine((value) => value.startDate <= value.endDate, {
      message: "Leave end date must be on or after the start date.",
      path: ["endDate"],
    }),
  users: z
    .object({
      username: z.string().trim().min(1).max(80),
      displayName: z.string().trim().min(1).max(120),
      role: z.enum(["manager", "pod_lead"]),
      employeeId: z.string().nullable(),
      podId: z.string().nullable(),
      active: z.boolean(),
    })
    .refine(
      (value) =>
        value.role === "manager" ||
        (value.employeeId !== null && value.podId !== null),
      { message: "A pod lead must be linked to an employee and pod.", path: ["podId"] },
    ),
};

type ValidatedData =
  | { resource: "pods"; data: z.infer<typeof schemas.pods> }
  | { resource: "employees"; data: z.infer<typeof schemas.employees> }
  | { resource: "brands"; data: z.infer<typeof schemas.brands> }
  | { resource: "processes"; data: z.infer<typeof schemas.processes> }
  | { resource: "brandProcesses"; data: z.infer<typeof schemas.brandProcesses> }
  | { resource: "assignments"; data: z.infer<typeof schemas.assignments> }
  | { resource: "holidays"; data: z.infer<typeof schemas.holidays> }
  | { resource: "leaves"; data: z.infer<typeof schemas.leaves> }
  | { resource: "users"; data: z.infer<typeof schemas.users> };

function parseOrThrow<T extends z.ZodType>(
  schema: T,
  value: unknown,
): z.infer<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const message = parsed.error.issues
      .map((issue) => `${issue.path.join(".") || "value"}: ${issue.message}`)
      .join("; ");
    throw new HTTPException(422, { message });
  }
  return parsed.data;
}

function validateData(resource: Resource, value: unknown): ValidatedData {
  switch (resource) {
    case "pods":
      return { resource, data: parseOrThrow(schemas.pods, value) };
    case "employees":
      return { resource, data: parseOrThrow(schemas.employees, value) };
    case "brands":
      return { resource, data: parseOrThrow(schemas.brands, value) };
    case "processes":
      return { resource, data: parseOrThrow(schemas.processes, value) };
    case "brandProcesses":
      return { resource, data: parseOrThrow(schemas.brandProcesses, value) };
    case "assignments":
      return { resource, data: parseOrThrow(schemas.assignments, value) };
    case "holidays":
      return { resource, data: parseOrThrow(schemas.holidays, value) };
    case "leaves":
      return { resource, data: parseOrThrow(schemas.leaves, value) };
    case "users":
      return { resource, data: parseOrThrow(schemas.users, value) };
  }
}

function findRecord(
  data: Awaited<ReturnType<typeof loadMasterData>>,
  resource: Resource,
  id: string,
): unknown {
  switch (resource) {
    case "pods":
      return data.pods.find((row) => row.id === id);
    case "employees":
      return data.employees.find((row) => row.id === id);
    case "brands":
      return data.brands.find((row) => row.id === id);
    case "processes":
      return data.processes.find((row) => row.id === id);
    case "brandProcesses":
      return data.brandProcesses.find((row) => row.id === id);
    case "assignments":
      return data.assignments.find(
        (row) => `${row.employeeId}|${row.brandProcessId}|${row.role}` === id,
      );
    case "holidays":
      return data.holidays.find((row) => row.date === id);
    case "leaves":
      return data.leaves.find((row) => row.id === id);
    case "users":
      return data.users.find((row) => row.id === id);
  }
}

async function writeAudit(
  env: WorkerEnv,
  actorId: string,
  action: string,
  resource: Resource,
  id: string,
  before: unknown,
  after: unknown,
): Promise<void> {
  await env.DB.prepare(
    "INSERT INTO audit_log (id, actor_user_id, action, entity_type, entity_id, before_json, after_json) VALUES (?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(
      crypto.randomUUID(),
      actorId,
      action,
      resource,
      id,
      before === null ? null : JSON.stringify(before),
      after === null ? null : JSON.stringify(after),
    )
    .run();
}

async function countReferences(
  env: WorkerEnv,
  resource: Resource,
  id: string,
): Promise<number> {
  const queries: Partial<Record<Resource, string[]>> = {
    pods: [
      "SELECT COUNT(*) AS count FROM employees WHERE pod_id = ?",
      "SELECT COUNT(*) AS count FROM users WHERE pod_id = ?",
    ],
    employees: [
      "SELECT COUNT(*) AS count FROM assignments WHERE employee_id = ?",
      "SELECT COUNT(*) AS count FROM roster_entries WHERE employee_id = ?",
      "SELECT COUNT(*) AS count FROM leaves WHERE employee_id = ?",
      "SELECT COUNT(*) AS count FROM users WHERE employee_id = ?",
    ],
    brands: ["SELECT COUNT(*) AS count FROM brand_processes WHERE brand_id = ?"],
    processes: ["SELECT COUNT(*) AS count FROM brand_processes WHERE process_id = ?"],
    brandProcesses: [
      "SELECT COUNT(*) AS count FROM assignments WHERE brand_process_id = ?",
      "SELECT COUNT(*) AS count FROM weekday_minimums WHERE brand_process_id = ?",
      "SELECT COUNT(*) AS count FROM roster_entry_processes WHERE brand_process_id = ?",
    ],
  };
  const counts = await Promise.all(
    (queries[resource] ?? []).map((query) =>
      env.DB.prepare(query).bind(id).first<{ count: number }>(),
    ),
  );
  return counts.reduce((total, row) => total + (row?.count ?? 0), 0);
}

async function insertRecord(
  c: AppContext,
  data: ValidatedData,
  id: string,
): Promise<unknown> {
  const db = getDatabase(c.env);
  switch (data.resource) {
    case "pods":
      return db.insert(pods).values({ id, name: data.data.name }).returning().get();
    case "employees":
      return db.insert(employees).values({ id, ...data.data }).returning().get();
    case "brands":
      return db.insert(brands).values({ id, ...data.data }).returning().get();
    case "processes":
      return db.insert(processes).values({ id, ...data.data }).returning().get();
    case "brandProcesses": {
      const { weekdayOverrides, ...values } = data.data;
      const row = await db
        .insert(brandProcesses)
        .values({ id, ...values })
        .returning()
        .get();
      const minimumRows = Object.entries(weekdayOverrides).map(([day, minimumStaff]) => ({
        brandProcessId: id,
        weekday: weekDays.findIndex((value) => value === day),
        minimumStaff,
      }));
      if (minimumRows.length > 0) await db.insert(weekdayMinimums).values(minimumRows);
      return { ...row, weekdayOverrides };
    }
    case "assignments":
      return db.insert(assignments).values(data.data).returning().get();
    case "holidays":
      return db.insert(holidays).values(data.data).returning().get();
    case "leaves":
      return db
        .insert(leaves)
        .values({ id, ...data.data, createdBy: c.get("user").id })
        .returning()
        .get();
    case "users":
      return db.insert(users).values({ id, ...data.data }).returning().get();
  }
}

async function updateRecord(
  c: AppContext,
  data: ValidatedData,
  id: string,
): Promise<unknown> {
  const db = getDatabase(c.env);
  switch (data.resource) {
    case "pods":
      return db.update(pods).set(data.data).where(eq(pods.id, id)).returning().get();
    case "employees":
      return db.update(employees).set(data.data).where(eq(employees.id, id)).returning().get();
    case "brands":
      return db.update(brands).set(data.data).where(eq(brands.id, id)).returning().get();
    case "processes":
      return db.update(processes).set(data.data).where(eq(processes.id, id)).returning().get();
    case "brandProcesses": {
      const { weekdayOverrides, ...values } = data.data;
      const row = await db
        .update(brandProcesses)
        .set(values)
        .where(eq(brandProcesses.id, id))
        .returning()
        .get();
      await db.delete(weekdayMinimums).where(eq(weekdayMinimums.brandProcessId, id));
      const minimumRows = Object.entries(weekdayOverrides).map(([day, minimumStaff]) => ({
        brandProcessId: id,
        weekday: weekDays.findIndex((value) => value === day),
        minimumStaff,
      }));
      if (minimumRows.length > 0) await db.insert(weekdayMinimums).values(minimumRows);
      return { ...row, weekdayOverrides };
    }
    case "assignments": {
      const [employeeId, brandProcessId, role] = id.split("|");
      if (!employeeId || !brandProcessId || !role) {
        throw new HTTPException(400, { message: "Assignment key is malformed." });
      }
      await c.env.DB.batch([
        c.env.DB.prepare(
          "DELETE FROM assignments WHERE employee_id = ? AND brand_process_id = ? AND role = ?",
        ).bind(employeeId, brandProcessId, role),
        c.env.DB.prepare(
          "INSERT INTO assignments (employee_id, brand_process_id, role) VALUES (?, ?, ?)",
        ).bind(data.data.employeeId, data.data.brandProcessId, data.data.role),
      ]);
      return data.data;
    }
    case "holidays":
      return db.update(holidays).set(data.data).where(eq(holidays.date, id)).returning().get();
    case "leaves":
      return db.update(leaves).set(data.data).where(eq(leaves.id, id)).returning().get();
    case "users":
      return db.update(users).set(data.data).where(eq(users.id, id)).returning().get();
  }
}

async function deleteRecord(
  c: AppContext,
  resource: Resource,
  id: string,
): Promise<void> {
  const db = getDatabase(c.env);
  switch (resource) {
    case "pods":
      await db.delete(pods).where(eq(pods.id, id));
      break;
    case "employees":
      await db.delete(employees).where(eq(employees.id, id));
      break;
    case "brands":
      await db.delete(brands).where(eq(brands.id, id));
      break;
    case "processes":
      await db.delete(processes).where(eq(processes.id, id));
      break;
    case "brandProcesses":
      await db.delete(brandProcesses).where(eq(brandProcesses.id, id));
      break;
    case "assignments": {
      const [employeeId, brandProcessId, role] = id.split("|");
      if (!employeeId || !brandProcessId || !role) {
        throw new HTTPException(400, { message: "Assignment key is malformed." });
      }
      await c.env.DB.prepare(
        "DELETE FROM assignments WHERE employee_id = ? AND brand_process_id = ? AND role = ?",
      ).bind(employeeId, brandProcessId, role).run();
      break;
    }
    case "holidays":
      await db.delete(holidays).where(eq(holidays.date, id));
      break;
    case "leaves":
      await db.delete(leaves).where(eq(leaves.id, id));
      break;
    case "users":
      await db.delete(users).where(eq(users.id, id));
      break;
  }
}

export function registerMasterRoutes(app: App): void {
  app.post(
    "/api/master/:resource",
    zValidator("param", routeParams),
    zValidator("json", rowSchema),
    async (c) => {
      if (c.get("user").role !== "manager") {
        throw new HTTPException(403, { message: "Only managers can change master data." });
      }
      const { resource } = c.req.valid("param");
      const data = validateData(resource, c.req.valid("json").data);
      const id = crypto.randomUUID();
      const saved = await insertRecord(c, data, id);
      await writeAudit(c.env, c.get("user").id, "master.created", resource, id, null, saved);
      return c.json({ data: saved }, 201);
    },
  );

  app.put(
    "/api/master/:resource/:id",
    zValidator("param", idParams),
    zValidator("json", rowSchema),
    async (c) => {
      if (c.get("user").role !== "manager") {
        throw new HTTPException(403, { message: "Only managers can change master data." });
      }
      const { resource, id } = c.req.valid("param");
      const data = validateData(resource, c.req.valid("json").data);
      const current = findRecord(await loadMasterData(c.env), resource, id);
      if (!current) throw new HTTPException(404, { message: "Master record not found." });
      const saved = await updateRecord(c, data, id);
      await writeAudit(c.env, c.get("user").id, "master.updated", resource, id, current, saved);
      return c.json({ data: saved });
    },
  );

  app.delete(
    "/api/master/:resource/:id",
    zValidator("param", idParams),
    async (c) => {
      if (c.get("user").role !== "manager") {
        throw new HTTPException(403, { message: "Only managers can change master data." });
      }
      const { resource, id } = c.req.valid("param");
      const current = findRecord(await loadMasterData(c.env), resource, id);
      if (!current) throw new HTTPException(404, { message: "Master record not found." });
      if ((await countReferences(c.env, resource, id)) > 0) {
        throw new HTTPException(409, {
          message: "This record is in use. Remove or reassign its dependent records first.",
        });
      }
      await deleteRecord(c, resource, id);
      await writeAudit(c.env, c.get("user").id, "master.deleted", resource, id, current, null);
      return c.json({ deleted: true });
    },
  );
}
