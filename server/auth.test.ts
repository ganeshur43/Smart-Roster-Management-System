import { describe, expect, it } from "vitest";
import { Hono } from "hono";
import { canEditEmployee, requireRoles } from "./auth";
import type { AppVariables, AuthenticatedUser, WorkerEnv } from "./types";

const podLead: AuthenticatedUser = {
  id: "lead-1",
  username: "lead-pod-01",
  displayName: "Pod Lead",
  role: "pod_lead",
  employeeId: "emp-1",
  podId: "pod-1",
};

const env = {
  DB: {} as D1Database,
  ASSETS: {
    fetch: async () => new Response(),
    connect: () => {
      throw new Error("Asset binding socket is not used by authorization tests.");
    },
  },
  MANAGER_PASSWORD: "",
  POD_LEAD_PASSWORD: "",
  SESSION_SECRET: "x".repeat(32),
} satisfies WorkerEnv;

describe("role and pod authorization", () => {
  it("allows a pod lead only to edit their own pod employees", () => {
    expect(canEditEmployee(podLead, "pod-1")).toBe(true);
    expect(canEditEmployee(podLead, "pod-2")).toBe(false);
    expect(
      canEditEmployee(
        { ...podLead, role: "manager", podId: null },
        "pod-2",
      ),
    ).toBe(true);
  });

  it("returns 403 for direct publish-route requests from a pod lead", async () => {
    const app = new Hono<{ Bindings: WorkerEnv; Variables: AppVariables }>();
    app.use("*", async (c, next) => {
      c.set("user", podLead);
      await next();
    });
    app.post("/api/rosters/:month/publish", requireRoles("manager"), (c) =>
      c.json({ published: true }),
    );
    const response = await app.request(
      "http://roster.test/api/rosters/2027-01/publish",
      { method: "POST" },
      env,
    );
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: "You do not have permission for this action.",
    });
  });
});
