export type UserRole = "manager" | "pod_lead";

export interface AuthenticatedUser {
  id: string;
  username: string;
  displayName: string;
  role: UserRole;
  employeeId: string | null;
  podId: string | null;
}

export interface WorkerEnv {
  DB: D1Database;
  ASSETS: Fetcher;
  MANAGER_PASSWORD: string;
  POD_LEAD_PASSWORD: string;
  SESSION_SECRET: string;
  SESSION_COOKIE_NAME?: string;
  SESSION_TTL_SECONDS?: string;
}

export interface AppVariables {
  user: AuthenticatedUser;
}
