import { relations, sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const pods = sqliteTable("pods", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const employees = sqliteTable(
  "employees",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    podId: text("pod_id")
      .notNull()
      .references(() => pods.id, { onDelete: "restrict" }),
    preferredWeeklyOff: text("preferred_weekly_off").notNull(),
    maxConsecutiveDays: integer("max_consecutive_days").notNull().default(6),
    dailyCapacity: integer("daily_capacity").notNull().default(8),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("employees_pod_active_idx").on(table.podId, table.active)],
);

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    username: text("username").notNull().unique(),
    displayName: text("display_name").notNull(),
    role: text("role").notNull(),
    employeeId: text("employee_id").references(() => employees.id, {
      onDelete: "set null",
    }),
    podId: text("pod_id").references(() => pods.id, { onDelete: "set null" }),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("users_role_pod_idx").on(table.role, table.podId)],
);

export const brands = sqliteTable("brands", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const processes = sqliteTable("processes", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
});

export const brandProcesses = sqliteTable(
  "brand_processes",
  {
    id: text("id").primaryKey(),
    brandId: text("brand_id")
      .notNull()
      .references(() => brands.id, { onDelete: "cascade" }),
    processId: text("process_id")
      .notNull()
      .references(() => processes.id, { onDelete: "restrict" }),
    operatingCalendar: text("operating_calendar").notNull(),
    minimumStaff: integer("minimum_staff").notNull().default(1),
    workloadUnits: integer("workload_units").notNull().default(1),
    shiftStart: integer("shift_start").notNull(),
    shiftEnd: integer("shift_end").notNull(),
    activeFrom: text("active_from"),
    activeTo: text("active_to"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("brand_processes_brand_process_uq").on(table.brandId, table.processId),
    index("brand_processes_brand_idx").on(table.brandId),
    index("brand_processes_process_idx").on(table.processId),
  ],
);

export const weekdayMinimums = sqliteTable(
  "weekday_minimums",
  {
    brandProcessId: text("brand_process_id")
      .notNull()
      .references(() => brandProcesses.id, { onDelete: "cascade" }),
    weekday: integer("weekday").notNull(),
    minimumStaff: integer("minimum_staff").notNull(),
  },
  (table) => [
    uniqueIndex("weekday_minimums_process_day_uq").on(
      table.brandProcessId,
      table.weekday,
    ),
  ],
);

export const assignments = sqliteTable(
  "assignments",
  {
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    brandProcessId: text("brand_process_id")
      .notNull()
      .references(() => brandProcesses.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("assignments_employee_process_role_uq").on(
      table.employeeId,
      table.brandProcessId,
      table.role,
    ),
    index("assignments_process_role_idx").on(table.brandProcessId, table.role),
  ],
);

export const holidays = sqliteTable(
  "holidays",
  {
    date: text("date").primaryKey(),
    name: text("name").notNull(),
  },
  (table) => [index("holidays_date_idx").on(table.date)],
);

export const leaves = sqliteTable(
  "leaves",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    startDate: text("start_date").notNull(),
    endDate: text("end_date").notNull(),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("pending"),
    reason: text("reason").notNull(),
    createdBy: text("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("leaves_employee_dates_idx").on(
      table.employeeId,
      table.startDate,
      table.endDate,
      table.status,
    ),
  ],
);

export const compOffLedger = sqliteTable(
  "comp_off_ledger",
  {
    id: text("id").primaryKey(),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "cascade" }),
    earnedOn: text("earned_on").notNull(),
    usedOn: text("used_on"),
    source: text("source").notNull(),
    leaveId: text("leave_id").references(() => leaves.id, {
      onDelete: "set null",
    }),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("comp_off_employee_date_idx").on(table.employeeId, table.earnedOn)],
);

export const rosters = sqliteTable(
  "rosters",
  {
    id: text("id").primaryKey(),
    month: text("month").notNull(),
    version: integer("version").notNull().default(1),
    status: text("status").notNull().default("draft"),
    overrideReason: text("override_reason"),
    publishedAt: text("published_at"),
    publishedBy: text("published_by").references(() => users.id, {
      onDelete: "set null",
    }),
    updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("rosters_month_uq").on(table.month),
    index("rosters_status_month_idx").on(table.status, table.month),
  ],
);

export const rosterEntries = sqliteTable(
  "roster_entries",
  {
    id: text("id").primaryKey(),
    rosterId: text("roster_id")
      .notNull()
      .references(() => rosters.id, { onDelete: "cascade" }),
    employeeId: text("employee_id")
      .notNull()
      .references(() => employees.id, { onDelete: "restrict" }),
    date: text("date").notNull(),
    status: text("status").notNull(),
    locked: integer("locked", { mode: "boolean" }).notNull().default(false),
    compOffEarned: integer("comp_off_earned", { mode: "boolean" })
      .notNull()
      .default(false),
  },
  (table) => [
    uniqueIndex("roster_entries_roster_employee_date_uq").on(
      table.rosterId,
      table.employeeId,
      table.date,
    ),
    index("roster_entries_date_status_idx").on(table.rosterId, table.date, table.status),
    index("roster_entries_employee_date_idx").on(table.employeeId, table.date),
  ],
);

export const rosterEntryProcesses = sqliteTable(
  "roster_entry_processes",
  {
    rosterEntryId: text("roster_entry_id")
      .notNull()
      .references(() => rosterEntries.id, { onDelete: "cascade" }),
    brandProcessId: text("brand_process_id")
      .notNull()
      .references(() => brandProcesses.id, { onDelete: "restrict" }),
  },
  (table) => [
    uniqueIndex("roster_entry_processes_entry_process_uq").on(
      table.rosterEntryId,
      table.brandProcessId,
    ),
    index("roster_entry_processes_process_idx").on(table.brandProcessId),
  ],
);

export const rosterVersions = sqliteTable(
  "roster_versions",
  {
    id: text("id").primaryKey(),
    rosterId: text("roster_id")
      .notNull()
      .references(() => rosters.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    snapshotJson: text("snapshot_json").notNull(),
    publishedBy: text("published_by").references(() => users.id, {
      onDelete: "set null",
    }),
    overrideReason: text("override_reason"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    uniqueIndex("roster_versions_roster_version_uq").on(
      table.rosterId,
      table.version,
    ),
    index("roster_versions_created_idx").on(table.rosterId, table.createdAt),
  ],
);

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    actorUserId: text("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    beforeJson: text("before_json"),
    afterJson: text("after_json"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [
    index("audit_log_entity_created_idx").on(
      table.entityType,
      table.entityId,
      table.createdAt,
    ),
  ],
);

export const notifications = sqliteTable(
  "notifications",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    href: text("href").notNull(),
    readAt: text("read_at"),
    createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => [index("notifications_user_read_created_idx").on(table.userId, table.readAt, table.createdAt)],
);

export const podsRelations = relations(pods, ({ many }) => ({
  employees: many(employees),
  users: many(users),
}));

export const employeesRelations = relations(employees, ({ many, one }) => ({
  pod: one(pods, { fields: [employees.podId], references: [pods.id] }),
  assignments: many(assignments),
  rosterEntries: many(rosterEntries),
  leaves: many(leaves),
}));

export const usersRelations = relations(users, ({ one }) => ({
  employee: one(employees, {
    fields: [users.employeeId],
    references: [employees.id],
  }),
  pod: one(pods, { fields: [users.podId], references: [pods.id] }),
}));
