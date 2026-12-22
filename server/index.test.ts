import { describe, expect, it } from "vitest";
import app from "./index";
import type { WorkerEnv } from "./types";

const testEnv = {
  DB: {} as D1Database,
  ASSETS: {
    fetch: async () => new Response(),
    connect: () => {
      throw new Error("Asset binding socket is not used by API tests.");
    },
  },
  MANAGER_PASSWORD: "test-password",
  POD_LEAD_PASSWORD: "test-password",
  SESSION_SECRET: "x".repeat(32),
} satisfies WorkerEnv;

describe("Worker API boundaries", () => {
  it("reports health without leaking database contents", async () => {
    const response = await app.request("http://roster.test/api/health");
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok" });
  });

  it("requires a signed session for protected API routes", async () => {
    const response = await app.request("http://roster.test/api/master", {}, testEnv);
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      error: "Authentication required.",
    });
  });

  it("validates login input before touching the database", async () => {
    const response = await app.request("http://roster.test/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "", password: "" }),
    });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toHaveProperty("error");
  });
});
