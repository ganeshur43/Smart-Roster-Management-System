import { zValidator } from "@hono/zod-validator";
import { and, desc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { validateRoster } from "../src/engine/validate";
import { applyBackupFix, RepairError } from "../src/engine/repair";
import { assertPublishAllowed, PublishBlockedError } from "../src/engine/publish";
import { buildGuardedInsert } from "./write-batch";
import { auditLog, rosterVersions, users } from "../src/db/schema";
import {
  canEditEmployee,
  clearSession,
  establishSession,
  passwordMatches,
  requireRoles,
  requireSession,
} from "./auth";
import { registerMasterRoutes } from "./master";
import { getDatabase, loadMasterData, loadRosterInput } from "./repository";
import type { RosterEntry } from "../src/engine/types";
import type { AppVariables, WorkerEnv } from "./types";
import {
  dateParamSchema,
  loginSchema,
  manualEntrySchema,
  monthSchema,
  notificationParamSchema,
  publishSchema,
  repairSchema,
  reopenSchema,
  saveRosterSchema,
} from "./validation";

type App = Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>;

const app: App = new Hono();
const loginRoleSchema = z.enum(["manager", "pod_lead"]);
const monthParams = z.object({ month: monthSchema });
const cellParams = dateParamSchema;
const monthQuery = z.object({ month: monthSchema });

function assertMonth(month: string): void {
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const monthNumber = Number(monthText);
  if (
    !/^\d{4}-\d{2}$/.test(month) ||
    !Number.isInteger(year) ||
    monthNumber < 1 ||
    monthNumber > 12
  ) {
    throw new HTTPException(400, { message: "Month must use a real YYYY-MM value." });
  }
}

function preparedInsert(
  env: WorkerEnv,
  table: "roster_entries" | "roster_entry_processes",
  columns: string[],
  rows: unknown[][],
  chunkSize: number,
  guard: { rosterId: string; version: number; nonce: string },
): D1PreparedStatement[] {
  const statements: D1PreparedStatement[] = [];
  for (let offset = 0; offset < rows.length; offset += chunkSize) {
    const chunk = rows.slice(offset, offset + chunkSize);
    const insert = buildGuardedInsert({
      table,
      columns,
      rows: chunk,
      guard,
    });
    if (!insert) continue;
    statements.push(
      env.DB.prepare(insert.sql).bind(...insert.values),
    );
  }
  return statements;
}

function sameEntry(a: RosterEntry, b: RosterEntry): boolean {
  return (
    a.employeeId === b.employeeId &&
    a.date === b.date &&
    a.status === b.status &&
    a.locked === b.locked &&
    a.compOffEarned === b.compOffEarned &&
    [...a.processIds].sort().join("|") === [...b.processIds].sort().join("|")
  );
}

async function saveEntries(input: {
  env: WorkerEnv;
  rosterId: string | null;
  month: string;
  version: number;
  entries: RosterEntry[];
  actorId: string;
  action: string;
  before: RosterEntry[];
}): Promise<{ rosterId: string; version: number }> {
  const rosterId = input.rosterId ?? crypto.randomUUID();
  const nextVersion = input.version + 1;
  const writeNonce = crypto.randomUUID();
  const statements: D1PreparedStatement[] = [
    input.env.DB.prepare(
      "INSERT INTO rosters (id, month, version, status) VALUES (?, ?, 0, 'draft') ON CONFLICT(month) DO NOTHING",
    ).bind(rosterId, input.month),
    input.env.DB.prepare(
      "UPDATE rosters SET version = ?, updated_at = ? WHERE id = ? AND version = ? AND status = 'draft'",
    ).bind(nextVersion, writeNonce, rosterId, input.version),
    input.env.DB.prepare(
      `DELETE FROM roster_entries
       WHERE roster_id = ?
       AND EXISTS (
         SELECT 1 FROM rosters
         WHERE id = ? AND version = ? AND status = 'draft' AND updated_at = ?
       )`,
    ).bind(rosterId, rosterId, nextVersion, writeNonce),
  ];
  const entryRows: unknown[][] = [];
  const processRows: unknown[][] = [];
  for (const entry of input.entries) {
    const entryId = crypto.randomUUID();
    entryRows.push([
      entryId,
      rosterId,
      entry.employeeId,
      entry.date,
      entry.status,
      entry.locked ? 1 : 0,
      entry.compOffEarned ? 1 : 0,
    ]);
    for (const processId of entry.processIds) {
      processRows.push([entryId, processId]);
    }
  }
  statements.push(
    ...preparedInsert(
      input.env,
      "roster_entries",
      [
        "id",
        "roster_id",
        "employee_id",
        "date",
        "status",
        "locked",
        "comp_off_earned",
      ],
      entryRows,
      12,
      { rosterId, version: nextVersion, nonce: writeNonce },
    ),
    ...preparedInsert(
      input.env,
      "roster_entry_processes",
      ["roster_entry_id", "brand_process_id"],
      processRows,
      40,
      { rosterId, version: nextVersion, nonce: writeNonce },
    ),
  );
  statements.push(
    input.env.DB.prepare(
      `INSERT INTO audit_log
        (id, actor_user_id, action, entity_type, entity_id, before_json, after_json)
       SELECT ?, ?, ?, 'roster', ?, ?, ?
       WHERE EXISTS (SELECT 1 FROM rosters WHERE id = ? AND version = ? AND status = 'draft' AND updated_at = ?)`,
    ).bind(
      crypto.randomUUID(),
      input.actorId,
      input.action,
      rosterId,
      JSON.stringify(input.before),
      JSON.stringify(input.entries),
      rosterId,
      nextVersion,
      writeNonce,
    ),
  );
  const results = await input.env.DB.batch(statements);
  if (results[1]?.meta.changes !== 1) {
    throw new HTTPException(409, {
      message: "Roster changed or was published. Reload it before saving.",
    });
  }
  return { rosterId, version: nextVersion };
}

function assertApprovedLeaveUnchanged(
  input: Awaited<ReturnType<typeof loadRosterInput>>["input"],
  entries: RosterEntry[],
): void {
  for (const entry of entries) {
    if (
      entry.status === "work" &&
      input.leaves.some(
        (leave) =>
          leave.employeeId === entry.employeeId &&
          leave.status === "approved" &&
          leave.startDate <= entry.date &&
          leave.endDate >= entry.date,
      )
    ) {
      throw new HTTPException(422, {
        message: `Approved leave cannot be overridden (${entry.employeeId}, ${entry.date}).`,
      });
    }
  }
}

app.use("*", async (c, next) => {
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  await next();
});

app.get("/api/health", (c) => c.json({ status: "ok" }));

app.post("/api/auth/login", zValidator("json", loginSchema), async (c) => {
  const { username, password } = c.req.valid("json");
  const db = getDatabase(c.env);
  const row = await db.select().from(users).where(eq(users.username, username)).get();
  if (!row?.active) return c.json({ error: "Invalid username or password." }, 401);
  const role = loginRoleSchema.safeParse(row.role);
  if (!role.success) return c.json({ error: "This account has an unsupported role." }, 403);
  const expected =
    role.data === "manager" ? c.env.MANAGER_PASSWORD : c.env.POD_LEAD_PASSWORD;
  if (!expected || !(await passwordMatches(password, expected))) {
    return c.json({ error: "Invalid username or password." }, 401);
  }
  const user = {
    id: row.id,
    username: row.username,
    displayName: row.displayName,
    role: role.data,
    employeeId: row.employeeId,
    podId: row.podId,
  };
  await establishSession(c, user);
  return c.json({ user });
});

app.post("/api/auth/logout", (c) => {
  clearSession(c);
  return c.json({ ok: true });
});

app.use("/api/*", async (c, next) => {
  if (c.req.path === "/api/auth/login" || c.req.path === "/api/auth/logout") {
    return next();
  }
  return requireSession(c, next);
});

app.get("/api/auth/session", (c) => c.json({ user: c.get("user") }));

app.get("/api/notifications", async (c) => {
  const rows = await c.env.DB.prepare(
    `SELECT id, title, body, href, read_at AS readAt, created_at AS createdAt
     FROM notifications
     WHERE user_id = ?
     ORDER BY created_at DESC
     LIMIT 50`,
  )
    .bind(c.get("user").id)
    .all<{
      id: string;
      title: string;
      body: string;
      href: string;
      readAt: string | null;
      createdAt: string;
    }>();
  return c.json({ notifications: rows.results });
});

app.post(
  "/api/notifications/:id/read",
  zValidator("param", notificationParamSchema),
  async (c) => {
    const { id } = c.req.valid("param");
    const result = await c.env.DB.prepare(
      "UPDATE notifications SET read_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ? AND read_at IS NULL",
    )
      .bind(id, c.get("user").id)
      .run();
    if (result.meta.changes === 0) {
      const existing = await c.env.DB.prepare(
        "SELECT id FROM notifications WHERE id = ? AND user_id = ?",
      )
        .bind(id, c.get("user").id)
        .first();
      if (!existing) throw new HTTPException(404, { message: "Notification not found." });
    }
    return c.json({ ok: true });
  },
);

app.get("/api/audit", requireRoles("manager"), async (c) => {
  const rows = await getDatabase(c.env)
    .select({
      id: auditLog.id,
      actorName: users.displayName,
      action: auditLog.action,
      entityType: auditLog.entityType,
      entityId: auditLog.entityId,
      beforeJson: sql<string | null>`substr(${auditLog.beforeJson}, 1, 1200)`,
      afterJson: sql<string | null>`substr(${auditLog.afterJson}, 1, 1200)`,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .leftJoin(users, eq(auditLog.actorUserId, users.id))
    .orderBy(desc(auditLog.createdAt))
    .limit(100);
  return c.json({ entries: rows });
});

app.get(
  "/api/bootstrap",
  zValidator("query", monthQuery),
  async (c) => {
    const { month } = c.req.valid("query");
    assertMonth(month);
    const [masterData, rosterState] = await Promise.all([
      loadMasterData(c.env),
      loadRosterInput(c.env, month),
    ]);
    const conflicts = rosterState.entries.length
      ? validateRoster({
          ...rosterState.input,
          entries: rosterState.entries,
        })
      : [];
    return c.json({
      user: c.get("user"),
      month,
      roster: {
        id: rosterState.rosterId,
        version: rosterState.version,
        status: rosterState.status,
      },
      counts: {
        employees: masterData.employees.length,
        brands: masterData.brands.length,
        openHardConflicts: conflicts.filter((item) => item.severity === "hard").length,
      },
      ...masterData,
    });
  },
);

app.get(
  "/api/rosters/:month/input",
  zValidator("param", monthParams),
  async (c) => {
    const { month } = c.req.valid("param");
    assertMonth(month);
    const state = await loadRosterInput(c.env, month);
    return c.json({
      month,
      rosterId: state.rosterId,
      version: state.version,
      status: state.status,
      input: state.input,
      entries: state.entries,
    });
  },
);

app.get(
  "/api/rosters/:month",
  zValidator("param", monthParams),
  async (c) => {
    const { month } = c.req.valid("param");
    assertMonth(month);
    const state = await loadRosterInput(c.env, month);
    const conflicts = state.entries.length
      ? validateRoster({ ...state.input, entries: state.entries })
      : [];
    return c.json({
      month,
      rosterId: state.rosterId,
      version: state.version,
      status: state.status,
      entries: state.entries,
      conflicts,
    });
  },
);

app.get(
  "/api/rosters/:month/history",
  requireRoles("manager"),
  zValidator("param", monthParams),
  async (c) => {
    const { month } = c.req.valid("param");
    assertMonth(month);
    const state = await loadRosterInput(c.env, month);
    if (!state.rosterId) return c.json({ versions: [], audit: [] });
    const db = getDatabase(c.env);
    const [versions, audit] = await Promise.all([
      db
        .select({
          version: rosterVersions.version,
          publishedByName: users.displayName,
          overrideReason: rosterVersions.overrideReason,
          createdAt: rosterVersions.createdAt,
        })
        .from(rosterVersions)
        .leftJoin(users, eq(rosterVersions.publishedBy, users.id))
        .where(eq(rosterVersions.rosterId, state.rosterId))
        .orderBy(desc(rosterVersions.version)),
      db
        .select({
          id: auditLog.id,
          actorName: users.displayName,
          action: auditLog.action,
          beforeJson: sql<string | null>`substr(${auditLog.beforeJson}, 1, 1200)`,
          afterJson: sql<string | null>`substr(${auditLog.afterJson}, 1, 1200)`,
          createdAt: auditLog.createdAt,
        })
        .from(auditLog)
        .leftJoin(users, eq(auditLog.actorUserId, users.id))
        .where(
          and(eq(auditLog.entityType, "roster"), eq(auditLog.entityId, state.rosterId)),
        )
        .orderBy(desc(auditLog.createdAt))
        .limit(100),
    ]);
    return c.json({ versions, audit });
  },
);

app.post(
  "/api/rosters/:month/save",
  requireRoles("manager"),
  zValidator("param", monthParams),
  zValidator("json", saveRosterSchema),
  async (c) => {
    const { month } = c.req.valid("param");
    assertMonth(month);
    const body = c.req.valid("json");
    const state = await loadRosterInput(c.env, month);
    if (state.version !== body.version) {
      throw new HTTPException(409, { message: "Roster version is stale. Reload and retry." });
    }
    if (state.status === "published") {
      throw new HTTPException(409, { message: "Published rosters cannot be edited." });
    }
    const previousLocked = new Map(
      state.entries
        .filter((entry) => entry.locked)
        .map((entry) => [`${entry.employeeId}|${entry.date}`, entry]),
    );
    for (const locked of previousLocked.values()) {
      const replacement = body.entries.find(
        (entry) =>
          entry.employeeId === locked.employeeId && entry.date === locked.date,
      );
      if (!replacement || !sameEntry(locked, replacement)) {
        throw new HTTPException(422, {
          message: `Locked roster cell ${locked.employeeId} on ${locked.date} must be preserved.`,
        });
      }
    }
    const knownEmployees = new Set(state.input.employees.map((employee) => employee.id));
    const knownProcesses = new Set(state.input.processes.map((process) => process.id));
    if (
      body.entries.some(
        (entry) =>
          !knownEmployees.has(entry.employeeId) ||
          entry.processIds.some((processId) => !knownProcesses.has(processId)),
      )
    ) {
      throw new HTTPException(422, { message: "Roster entries reference unknown employees or processes." });
    }
    const entries: RosterEntry[] = body.entries;
    assertApprovedLeaveUnchanged(state.input, entries);
    const conflicts = validateRoster({ ...state.input, entries });
    const saved = await saveEntries({
      env: c.env,
      rosterId: state.rosterId,
      month,
      version: state.version,
      entries,
      actorId: c.get("user").id,
      action: "roster.generated",
      before: state.entries,
    });
    return c.json({ ...saved, conflicts });
  },
);

app.put(
  "/api/rosters/:month/entries/:employeeId/:date",
  requireRoles("manager", "pod_lead"),
  zValidator("param", cellParams),
  zValidator("json", manualEntrySchema),
  async (c) => {
    const { month, employeeId, date } = c.req.valid("param");
    assertMonth(month);
    if (!date.startsWith(`${month}-`)) {
      throw new HTTPException(400, { message: "Cell date must belong to the requested month." });
    }
    const body = c.req.valid("json");
    const state = await loadRosterInput(c.env, month);
    if (!state.rosterId || state.status === "published") {
      throw new HTTPException(409, { message: "A draft roster is required before editing cells." });
    }
    if (state.version !== body.version) {
      throw new HTTPException(409, { message: "Roster version is stale. Reload and retry." });
    }
    const employee = state.input.employees.find((item) => item.id === employeeId);
    if (!employee) throw new HTTPException(404, { message: "Employee not found." });
    const user = c.get("user");
    if (!canEditEmployee(user, employee.podId)) {
      throw new HTTPException(403, { message: "Pod leads may only edit employees in their own pod." });
    }
    const current = state.entries.find(
      (entry) => entry.employeeId === employeeId && entry.date === date,
    );
    if (!current) throw new HTTPException(404, { message: "Roster cell not found." });
    if (
      current.locked &&
      (user.role !== "manager" || body.locked !== false)
    ) {
      throw new HTTPException(409, {
        message: "This roster cell is locked. A manager must explicitly unlock it before editing.",
      });
    }
    const replacement: RosterEntry = {
      ...current,
      status: body.status,
      processIds: [...new Set(body.processIds)],
      locked: body.locked ?? current.locked,
    };
    const entries = state.entries.map((entry) =>
      entry.employeeId === employeeId && entry.date === date ? replacement : entry,
    );
    if (
      replacement.status === "work" &&
      state.input.leaves.some(
        (leave) =>
          leave.employeeId === employeeId &&
          leave.status === "approved" &&
          leave.startDate <= date &&
          leave.endDate >= date,
      )
    ) {
      throw new HTTPException(422, {
        message: "Approved leave cannot be overridden by a manual cell edit.",
      });
    }
    const conflicts = validateRoster({ ...state.input, entries });
    const saved = await saveEntries({
      env: c.env,
      rosterId: state.rosterId,
      month,
      version: state.version,
      entries,
      actorId: user.id,
      action: "roster.cell_updated",
      before: [current],
    });
    return c.json({
      ...saved,
      entry: replacement,
      conflicts,
    });
  },
);

app.post(
  "/api/rosters/:month/publish",
  requireRoles("manager"),
  zValidator("param", monthParams),
  zValidator("json", publishSchema),
  async (c) => {
    const { month } = c.req.valid("param");
    assertMonth(month);
    const { version, overrideReason } = c.req.valid("json");
    const state = await loadRosterInput(c.env, month);
    if (!state.rosterId || state.version !== version) {
      throw new HTTPException(409, { message: "Roster version is stale. Reload before publishing." });
    }
    if (state.status === "published") {
      throw new HTTPException(409, { message: "This roster is already published." });
    }
    const conflicts = validateRoster({ ...state.input, entries: state.entries });
    try {
      assertPublishAllowed(conflicts, overrideReason);
    } catch (error) {
      if (error instanceof PublishBlockedError) {
        throw new HTTPException(422, { message: error.message });
      }
      throw error;
    }

    const db = getDatabase(c.env);
    const podLeads = await db
      .select()
      .from(users)
      .where(eq(users.role, "pod_lead"));
    const nextVersion = version + 1;
    const statements = [
      c.env.DB.prepare(
        "UPDATE rosters SET status = 'published', version = ?, published_at = CURRENT_TIMESTAMP, published_by = ?, override_reason = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND version = ? AND status = 'draft'",
      ).bind(nextVersion, c.get("user").id, overrideReason?.trim() || null, state.rosterId, version),
      c.env.DB.prepare(
        "INSERT INTO roster_versions (id, roster_id, version, snapshot_json, published_by, override_reason) SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM rosters WHERE id = ? AND version = ? AND status = 'published')",
      ).bind(
        crypto.randomUUID(),
        state.rosterId,
        nextVersion,
        JSON.stringify(state.entries),
        c.get("user").id,
        overrideReason?.trim() || null,
        state.rosterId,
        nextVersion,
      ),
      c.env.DB.prepare(
        "INSERT INTO audit_log (id, actor_user_id, action, entity_type, entity_id, before_json, after_json) SELECT ?, ?, 'roster.published', 'roster', ?, ?, ? WHERE EXISTS (SELECT 1 FROM rosters WHERE id = ? AND version = ? AND status = 'published')",
      ).bind(
        crypto.randomUUID(),
        c.get("user").id,
        state.rosterId,
        JSON.stringify({ status: "draft", version }),
        JSON.stringify({ status: "published", version: nextVersion, overrideReason: overrideReason ?? null }),
        state.rosterId,
        nextVersion,
      ),
      ...state.entries
        .filter((entry) => entry.compOffEarned)
        .map((entry) =>
          c.env.DB.prepare(
            `INSERT INTO comp_off_ledger (id, employee_id, earned_on, source)
             SELECT ?, ?, ?, 'holiday_work'
             WHERE EXISTS (
               SELECT 1 FROM rosters WHERE id = ? AND version = ? AND status = 'published'
             )
             AND NOT EXISTS (
               SELECT 1 FROM comp_off_ledger
               WHERE employee_id = ? AND earned_on = ? AND source = 'holiday_work'
             )`,
          ).bind(
            crypto.randomUUID(),
            entry.employeeId,
            entry.date,
            state.rosterId,
            nextVersion,
            entry.employeeId,
            entry.date,
          ),
        ),
      ...podLeads.map((lead) =>
        c.env.DB.prepare(
          "INSERT INTO notifications (id, user_id, title, body, href) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM rosters WHERE id = ? AND version = ? AND status = 'published')",
        ).bind(
          crypto.randomUUID(),
          lead.id,
          `Roster ${month} published`,
          `The roster for ${month} is now published.`,
          `/roster/${month}`,
          state.rosterId,
          nextVersion,
        ),
      ),
    ];
    const results = await c.env.DB.batch(statements);
    if (results[0]?.meta.changes !== 1) {
      throw new HTTPException(409, { message: "Roster changed while publishing. Reload and retry." });
    }
    return c.json({ rosterId: state.rosterId, version: nextVersion, conflicts });
  },
);

app.post(
  "/api/rosters/:month/reopen",
  requireRoles("manager"),
  zValidator("param", monthParams),
  zValidator("json", reopenSchema),
  async (c) => {
    const { month } = c.req.valid("param");
    const { version, reason } = c.req.valid("json");
    assertMonth(month);
    const state = await loadRosterInput(c.env, month);
    if (!state.rosterId || state.version !== version) {
      throw new HTTPException(409, { message: "Roster version is stale. Reload before reopening." });
    }
    if (state.status !== "published") {
      throw new HTTPException(409, { message: "Only a published roster can be reopened." });
    }
    const nextVersion = version + 1;
    const results = await c.env.DB.batch([
      c.env.DB.prepare(
        "UPDATE rosters SET status = 'draft', version = ?, published_at = NULL, published_by = NULL, override_reason = NULL, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND version = ? AND status = 'published'",
      ).bind(nextVersion, state.rosterId, version),
      c.env.DB.prepare(
        "INSERT INTO audit_log (id, actor_user_id, action, entity_type, entity_id, before_json, after_json) SELECT ?, ?, 'roster.reopened', 'roster', ?, ?, ? WHERE EXISTS (SELECT 1 FROM rosters WHERE id = ? AND version = ? AND status = 'draft')",
      ).bind(
        crypto.randomUUID(),
        c.get("user").id,
        state.rosterId,
        JSON.stringify({ status: "published", version }),
        JSON.stringify({ status: "draft", version: nextVersion, reason }),
        state.rosterId,
        nextVersion,
      ),
    ]);
    if (results[0]?.meta.changes !== 1) {
      throw new HTTPException(409, { message: "Roster changed while reopening. Reload and retry." });
    }
    return c.json({ rosterId: state.rosterId, version: nextVersion, status: "draft" });
  },
);

app.post(
  "/api/rosters/:month/repair",
  requireRoles("manager"),
  zValidator("param", monthParams),
  zValidator("json", repairSchema),
  async (c) => {
    const { month } = c.req.valid("param");
    const request = c.req.valid("json");
    assertMonth(month);
    if (!request.date.startsWith(`${month}-`)) {
      throw new HTTPException(400, { message: "Repair date must belong to the requested month." });
    }
    const state = await loadRosterInput(c.env, month);
    if (!state.rosterId || state.status === "published") {
      throw new HTTPException(409, { message: "A draft roster is required before applying a repair." });
    }
    if (state.version !== request.version) {
      throw new HTTPException(409, { message: "Roster version is stale. Reload before applying a repair." });
    }
    let repaired;
    try {
      repaired = applyBackupFix(state.input, state.entries, request);
    } catch (error) {
      if (error instanceof RepairError) {
        throw new HTTPException(422, { message: error.message });
      }
      throw error;
    }
    const saved = await saveEntries({
      env: c.env,
      rosterId: state.rosterId,
      month,
      version: state.version,
      entries: repaired.entries,
      actorId: c.get("user").id,
      action: "roster.backup_applied",
      before: repaired.diff.before,
    });
    return c.json({
      ...saved,
      diff: repaired.diff,
      recommendation: repaired.recommendation,
      conflicts: repaired.conflicts,
    });
  },
);

app.get("/api/master", async (c) => c.json(await loadMasterData(c.env)));
registerMasterRoutes(app);

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    return c.json({ error: error.message }, error.status);
  }
  console.error("Unhandled API error", error);
  return c.json({ error: "The request could not be completed. Check the input and try again." }, 500);
});

app.notFound((c) => {
  if (c.req.path.startsWith("/api/")) {
    return c.json({ error: "API route not found." }, 404);
  }
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;
