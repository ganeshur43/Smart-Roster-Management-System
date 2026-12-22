import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import type { Context, MiddlewareHandler } from "hono";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { z } from "zod";
import { users } from "../src/db/schema";
import type { AppVariables, AuthenticatedUser, WorkerEnv } from "./types";

const sessionPayloadSchema = z.object({
  sub: z.string().min(1),
  username: z.string().min(1),
  displayName: z.string().min(1),
  role: z.enum(["manager", "pod_lead"]),
  employeeId: z.string().nullable(),
  podId: z.string().nullable(),
  exp: z.number().int(),
});

function encode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function decode(value: string): Uint8Array {
  const normalized = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(normalized + "=".repeat((4 - (normalized.length % 4)) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function hmac(secret: string, value: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)),
  );
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let index = 0; index < a.length; index += 1) {
    mismatch |= a[index] ^ b[index];
  }
  return mismatch === 0;
}

export async function createSession(
  user: AuthenticatedUser,
  env: WorkerEnv,
): Promise<string> {
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }
  const ttlSeconds = Number(env.SESSION_TTL_SECONDS ?? "28800");
  const payload = {
    sub: user.id,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    employeeId: user.employeeId,
    podId: user.podId,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encodedPayload = encode(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = encode(await hmac(env.SESSION_SECRET, encodedPayload));
  return `${encodedPayload}.${signature}`;
}

async function verifySession(token: string, env: WorkerEnv): Promise<AuthenticatedUser | null> {
  const [encodedPayload, encodedSignature, extra] = token.split(".");
  if (!encodedPayload || !encodedSignature || extra || !env.SESSION_SECRET) {
    return null;
  }
  const expected = await hmac(env.SESSION_SECRET, encodedPayload);
  let provided: Uint8Array;
  try {
    provided = decode(encodedSignature);
  } catch {
    return null;
  }
  if (!constantTimeEqual(expected, provided)) return null;

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(decode(encodedPayload)));
  } catch {
    return null;
  }
  const parsed = sessionPayloadSchema.safeParse(payload);
  if (!parsed.success || parsed.data.exp <= Math.floor(Date.now() / 1000)) {
    return null;
  }
  return {
    id: parsed.data.sub,
    username: parsed.data.username,
    displayName: parsed.data.displayName,
    role: parsed.data.role,
    employeeId: parsed.data.employeeId,
    podId: parsed.data.podId,
  };
}

export async function establishSession(
  c: Context<{ Bindings: WorkerEnv; Variables: AppVariables }>,
  user: AuthenticatedUser,
): Promise<void> {
  const name = c.env.SESSION_COOKIE_NAME ?? "roster_session";
  const ttlSeconds = Number(c.env.SESSION_TTL_SECONDS ?? "28800");
  const secure = new URL(c.req.url).protocol === "https:";
  setCookie(c, name, await createSession(user, c.env), {
    httpOnly: true,
    secure,
    sameSite: "Strict",
    path: "/",
    maxAge: ttlSeconds,
  });
}

export function clearSession(
  c: Context<{ Bindings: WorkerEnv; Variables: AppVariables }>,
): void {
  deleteCookie(c, c.env.SESSION_COOKIE_NAME ?? "roster_session", {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === "https:",
    sameSite: "Strict",
    path: "/",
  });
}

export const requireSession: MiddlewareHandler<{
  Bindings: WorkerEnv;
  Variables: AppVariables;
}> = async (c, next) => {
  const token = getCookie(c, c.env.SESSION_COOKIE_NAME ?? "roster_session");
  const sessionUser = token ? await verifySession(token, c.env) : null;
  if (!sessionUser) return c.json({ error: "Authentication required." }, 401);
  const storedUser = await drizzle(c.env.DB)
    .select()
    .from(users)
    .where(eq(users.id, sessionUser.id))
    .get();
  if (!storedUser?.active) {
    return c.json({ error: "This account is inactive. Sign in again or contact a manager." }, 401);
  }
  const currentUser = {
    id: storedUser.id,
    username: storedUser.username,
    displayName: storedUser.displayName,
    role: sessionPayloadSchema.shape.role.parse(storedUser.role),
    employeeId: storedUser.employeeId,
    podId: storedUser.podId,
  };
  c.set("user", currentUser);
  await next();
};

export function requireRoles(
  ...roles: AuthenticatedUser["role"][]
): MiddlewareHandler<{ Bindings: WorkerEnv; Variables: AppVariables }> {
  return async (c, next) => {
    if (!roles.includes(c.get("user").role)) {
      return c.json({ error: "You do not have permission for this action." }, 403);
    }
    await next();
  };
}

export function canEditEmployee(
  user: AuthenticatedUser,
  employeePodId: string,
): boolean {
  return user.role === "manager" || user.podId === employeePodId;
}

export async function passwordMatches(
  submitted: string,
  expected: string,
): Promise<boolean> {
  const encoder = new TextEncoder();
  return constantTimeEqual(
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(submitted))),
    new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(expected))),
  );
}
