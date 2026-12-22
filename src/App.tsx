import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Database,
  FileClock,
  LayoutDashboard,
  LockKeyhole,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  apiRequest,
  jsonBody,
  type MasterData,
  type MasterRow,
  type RosterInputState,
  type RosterState,
  type SessionUser,
} from "./api";
import { minimumForDate, monthDates, operates, weekday } from "./engine/calendar";
import { affectedDatesForLeave } from "./engine/repair";
import type { RosterDiff } from "./engine/repair";
import { rosterCsv } from "./engine/csv";
import { validateRoster } from "./engine/validate";
import type {
  BackupRecommendation,
  BrandProcess,
  Conflict,
  Employee,
  RosterEntry,
  RosterInput,
} from "./engine/types";
import "./App.css";

type Page = "overview" | "roster" | "coverage" | "people" | "master";
type RosterView = "company" | "pod" | "employee" | "brand" | "process" | "date";
type MasterResource = keyof Pick<
  MasterData,
  | "pods"
  | "employees"
  | "brands"
  | "processes"
  | "brandProcesses"
  | "assignments"
  | "holidays"
  | "leaves"
  | "users"
>;
type EngineRequest =
  | { operation: "generate"; input: RosterInput }
  | {
      operation: "validate";
      input: RosterInput;
      entries: RosterEntry[];
    }
  | {
      operation: "recommend";
      input: RosterInput;
      entries: RosterEntry[];
      date: string;
      processId: string;
    };
interface EngineResponse {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}
interface Bootstrap extends MasterData {
  user: SessionUser;
  month: string;
  roster: { id: string | null; version: number; status: string | null };
  counts: { employees: number; brands: number; openHardConflicts: number };
}
interface RepairResponse {
  diff: RosterDiff;
  recommendation: BackupRecommendation;
  conflicts: Conflict[];
}
interface RosterHistoryResponse {
  versions: {
    version: number;
    publishedByName: string | null;
    overrideReason: string | null;
    createdAt: string;
  }[];
  audit: {
    id: string;
    actorName: string | null;
    action: string;
    beforeJson: string | null;
    afterJson: string | null;
    createdAt: string;
  }[];
}
interface GlobalAuditResponse {
  entries: {
    id: string;
    actorName: string | null;
    action: string;
    entityType: string;
    entityId: string;
    beforeJson: string | null;
    afterJson: string | null;
    createdAt: string;
  }[];
}
interface UserNotification {
  id: string;
  title: string;
  body: string;
  href: string;
  readAt: string | null;
  createdAt: string;
}
interface MasterEditorProps {
  resource: MasterResource;
  rows: MasterData;
  existing: MasterRow | null;
  onClose: () => void;
  onSave: (resource: MasterResource, values: Record<string, unknown>, id?: string) => Promise<void>;
}

const MONTH_START = "2027-01";
const PAGE_META: Record<Page, { title: string; subtitle: string }> = {
  overview: {
    title: "Operations overview",
    subtitle: "Coverage and staffing health across your operations.",
  },
  roster: {
    title: "Roster planning",
    subtitle: "Review employee schedules, resolve gaps, and edit draft cells.",
  },
  coverage: {
    title: "Daily coverage",
    subtitle: "Check operating demand and distinct staff coverage by process.",
  },
  people: {
    title: "People",
    subtitle: "Review pod membership, working patterns, and capacity.",
  },
  master: {
    title: "Master data",
    subtitle: "Manage the entities and relationships used by the roster engine.",
  },
};

const MASTER_LABELS: Record<MasterResource, string> = {
  employees: "Employees",
  pods: "Pods",
  brands: "Brands",
  processes: "Processes",
  brandProcesses: "Brand processes",
  assignments: "Assignments",
  holidays: "Holidays",
  leaves: "Leaves",
  users: "Users",
};

const MASTER_RESOURCES = Object.keys(MASTER_LABELS) as MasterResource[];
const WEEKDAY_OPTIONS = [
  ["sun", "Sunday"],
  ["mon", "Monday"],
  ["tue", "Tuesday"],
  ["wed", "Wednesday"],
  ["thu", "Thursday"],
  ["fri", "Friday"],
  ["sat", "Saturday"],
] as const;

function text(value: unknown): string {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : "";
}

function fieldValue(row: MasterRow, key: string): unknown {
  return Reflect.get(row, key);
}

function idFor(resource: MasterResource, row: MasterRow): string | undefined {
  if (resource === "assignments") {
    return `${text(row.employeeId)}|${text(row.brandProcessId)}|${text(row.role)}`;
  }
  if (resource === "holidays") return text(row.date);
  return typeof row.id === "string" ? row.id : undefined;
}

function displayMasterRow(
  resource: MasterResource,
  row: MasterRow,
  master: MasterData,
): { title: string; detail: string; status: string } {
  const employeeName = (id: string) =>
    text(master.employees.find((item) => item.id === id)?.name) || id;
  const brandName = (id: string) =>
    text(master.brands.find((item) => item.id === id)?.name) || id;
  const processName = (id: string) =>
    text(master.processes.find((item) => item.id === id)?.name) || id;
  if (resource === "employees") {
    return {
      title: text(row.name),
      detail: `${text(row.email)} · ${text(master.pods.find((pod) => pod.id === row.podId)?.name)}`,
      status: row.active === true ? "Active" : "Inactive",
    };
  }
  if (resource === "brandProcesses") {
    return {
      title: `${brandName(text(row.brandId))} · ${processName(text(row.processId))}`,
      detail: `${text(row.operatingCalendar).replaceAll("_", " ")} · minimum ${text(row.minimumStaff)} · ${text(row.workloadUnits)} workload`,
      status: row.activeFrom ? `From ${text(row.activeFrom)}` : "Active",
    };
  }
  if (resource === "assignments") {
    return {
      title: employeeName(text(row.employeeId)),
      detail: `${brandName(text(master.brandProcesses.find((process) => process.id === row.brandProcessId)?.brandId))} · ${processName(text(master.brandProcesses.find((process) => process.id === row.brandProcessId)?.processId))}`,
      status: text(row.role),
    };
  }
  if (resource === "leaves") {
    return {
      title: employeeName(text(row.employeeId)),
      detail: `${text(row.startDate)} – ${text(row.endDate)} · ${text(row.kind)}`,
      status: text(row.status),
    };
  }
  if (resource === "holidays") {
    return {
      title: text(row.name),
      detail: text(row.date),
      status: "Company holiday",
    };
  }
  if (resource === "users") {
    return {
      title: text(row.displayName),
      detail: text(row.username),
      status: text(row.role).replaceAll("_", " "),
    };
  }
  return {
    title: text(row.name) || `${brandName(text(row.brandId))} · ${processName(text(row.processId))}`,
    detail:
      resource === "pods"
        ? `${master.users.filter((user) => user.podId === row.id && user.role === "pod_lead").length} pod lead(s)`
        : "",
    status: row.active === false ? "Inactive" : "Active",
  };
}

function formatMonth(month: string): string {
  const [year, value] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(year, value - 1, 1)));
}

function createWorker(): Worker {
  return new Worker(new URL("./worker/roster.worker.ts", import.meta.url), {
    type: "module",
  });
}

function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [month, setMonth] = useState(MONTH_START);
  const [page, setPage] = useState<Page>("overview");
  const [master, setMaster] = useState<MasterData | null>(null);
  const [roster, setRoster] = useState<RosterState | null>(null);
  const [inputState, setInputState] = useState<RosterInputState | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const pendingWorker = useRef(
    new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void }>(),
  );

  useEffect(() => {
    const worker = createWorker();
    workerRef.current = worker;
    worker.addEventListener("message", (event: MessageEvent<EngineResponse>) => {
      const request = pendingWorker.current.get(event.data.id);
      if (!request) return;
      pendingWorker.current.delete(event.data.id);
      if (event.data.ok) request.resolve(event.data.result);
      else request.reject(new Error(event.data.error ?? "Scheduling worker failed."));
    });
    worker.addEventListener("error", (event) => {
      for (const request of pendingWorker.current.values()) {
        request.reject(new Error(event.message || "Scheduling worker stopped unexpectedly."));
      }
      pendingWorker.current.clear();
    });
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const runEngine = useCallback(<T,>(request: EngineRequest): Promise<T> => {
    const worker = workerRef.current;
    if (!worker) return Promise.reject(new Error("Scheduling worker is unavailable."));
    const id = crypto.randomUUID();
    return new Promise<T>((resolve, reject) => {
      pendingWorker.current.set(id, {
        resolve: (result) => resolve(result as T),
        reject,
      });
      worker.postMessage({ ...request, id });
    });
  }, []);

  useEffect(() => {
    let active = true;
    apiRequest<{ user: SessionUser }>("/api/auth/session")
      .then(({ user: current }) => {
        if (active) setUser(current);
      })
      .catch((sessionError: unknown) => {
        if (!active) return;
        setUser(null);
        const message =
          sessionError instanceof Error ? sessionError.message : "Session check failed.";
        if (message !== "Authentication required.") setError(message);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const reload = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [masterResult, rosterResult, inputResult] = await Promise.all([
        apiRequest<Bootstrap>(`/api/bootstrap?month=${encodeURIComponent(month)}`),
        apiRequest<RosterState>(`/api/rosters/${encodeURIComponent(month)}`),
        apiRequest<RosterInputState>(`/api/rosters/${encodeURIComponent(month)}/input`),
      ]);
      setMaster(masterResult);
      setRoster(rosterResult);
      setInputState(inputResult);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load roster data.");
    } finally {
      setLoading(false);
    }
  }, [month, user]);

  useEffect(() => {
    if (user) void reload();
  }, [reload, user]);

  const login = async (username: string, password: string) => {
    setBusy("login");
    setError(null);
    try {
      const result = await apiRequest<{ user: SessionUser }>("/api/auth/login", {
        method: "POST",
        body: jsonBody({ username, password }),
      });
      setError(null);
      setUser(result.user);
      setNotice(`Signed in as ${result.user.displayName}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Sign-in failed.");
    } finally {
      setBusy(null);
    }
  };

  const logout = async () => {
    setBusy("logout");
    try {
      await apiRequest<{ ok: boolean }>("/api/auth/logout", { method: "POST" });
      setUser(null);
      setMaster(null);
      setRoster(null);
      setInputState(null);
      setNotice(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not sign out.");
    } finally {
      setBusy(null);
    }
  };

  const generate = async () => {
    if (!inputState) return;
    setBusy("generate");
    setError(null);
    setNotice(null);
    try {
      const result = await runEngine<{
        entries: RosterEntry[];
        conflicts: Conflict[];
      }>({ operation: "generate", input: inputState.input });
      const saved = await apiRequest<{ rosterId: string; version: number; conflicts: Conflict[] }>(
        `/api/rosters/${encodeURIComponent(month)}/save`,
        {
          method: "POST",
          body: jsonBody({ version: inputState.version, entries: result.entries }),
        },
      );
      setNotice(
        `Draft generated and checked. ${saved.conflicts.filter((item) => item.severity === "hard").length} hard conflict(s) need attention.`,
      );
      await reload();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Roster generation failed.");
    } finally {
      setBusy(null);
    }
  };

  const publish = async () => {
    if (!roster) return;
    const hardCount = roster.conflicts.filter((item) => item.severity === "hard").length;
    let overrideReason: string | undefined;
    if (hardCount > 0) {
      overrideReason = window.prompt(
        `${hardCount} hard conflict(s) remain. Enter a written manager override reason to publish, or cancel.`,
      ) ?? undefined;
      if (!overrideReason?.trim()) return;
    }
    setBusy("publish");
    setError(null);
    try {
      await apiRequest(`/api/rosters/${encodeURIComponent(month)}/publish`, {
        method: "POST",
        body: jsonBody({ version: roster.version, overrideReason }),
      });
      setNotice("Roster published. Pod leads have been notified.");
      await reload();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Publishing failed.");
    } finally {
      setBusy(null);
    }
  };

  const saveManual = async (
    employeeId: string,
    date: string,
    values: { status: RosterEntry["status"]; processIds: string[]; locked?: boolean },
  ) => {
    if (!roster) return;
    setBusy("manual");
    setError(null);
    try {
      await apiRequest(
        `/api/rosters/${encodeURIComponent(month)}/entries/${encodeURIComponent(employeeId)}/${encodeURIComponent(date)}`,
        {
          method: "PUT",
          body: jsonBody({ version: roster.version, ...values }),
        },
      );
      setNotice(`Schedule updated for ${date}; coverage was revalidated.`);
      await reload();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Schedule edit failed.");
    } finally {
      setBusy(null);
    }
  };

  const findBackups = async (date: string, processId: string) => {
    if (!inputState || !roster) return [];
    return runEngine<BackupRecommendation[]>({
      operation: "recommend",
      input: inputState.input,
      entries: roster.entries,
      date,
      processId,
    });
  };

  const applyFix = async (
    date: string,
    processId: string,
    employeeId: string,
  ): Promise<RepairResponse> => {
    if (!roster) throw new Error("Load a draft roster before applying a fix.");
    setBusy("repair");
    setError(null);
    try {
      const result = await apiRequest<RepairResponse>(
        `/api/rosters/${encodeURIComponent(month)}/repair`,
        {
          method: "POST",
          body: jsonBody({
            version: roster.version,
            date,
            processId,
            employeeId,
          }),
        },
      );
      setNotice(`Backup applied on ${date}; only that date was repaired.`);
      await reload();
      return result;
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not apply backup fix.");
      throw requestError;
    } finally {
      setBusy(null);
    }
  };

  const saveMaster = async (
    resource: MasterResource,
    values: Record<string, unknown>,
    id?: string,
  ) => {
    const path = id
      ? `/api/master/${resource}/${encodeURIComponent(id)}`
      : `/api/master/${resource}`;
    await apiRequest(path, {
      method: id ? "PUT" : "POST",
      body: jsonBody({ data: values }),
    });
    if (resource === "leaves") {
      const affectedDates = affectedDatesForLeave(month, {
        startDate: text(values["startDate"]),
        endDate: text(values["endDate"]),
      });
      setNotice(
        `${values["status"] === "approved" ? "Leave approved." : "Leave saved."} ${
          roster?.rosterId
            ? `The roster was revalidated for ${affectedDates.length} affected date(s); any gaps remain visible for repair.`
            : `There is no roster for ${month} to revalidate yet.`
        }`,
      );
    } else if (resource === "brandProcesses") {
      setNotice("Process rule saved. Roster demand was revalidated against the updated calendar and staffing minimum.");
    } else {
      setNotice(`${MASTER_LABELS[resource]} saved.`);
    }
    await reload();
  };

  const removeMaster = async (resource: MasterResource, id: string) => {
    if (!window.confirm(`Delete this ${MASTER_LABELS[resource].toLowerCase()} record?`)) return;
    setBusy("delete");
    try {
      await apiRequest(`/api/master/${resource}/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      setNotice(`${MASTER_LABELS[resource]} record deleted.`);
      await reload();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Delete failed.");
    } finally {
      setBusy(null);
    }
  };

  if (checkingSession) {
    return (
      <div className="loading-state" role="status" aria-live="polite">
        <RefreshCw size={17} className="animate-spin" /> Checking your session…
      </div>
    );
  }
  if (!user) {
    return <LoginScreen onLogin={login} busy={busy === "login"} error={error} />;
  }

  const title = PAGE_META[page];
  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Main navigation">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">R</div>
          <div>
            <div className="brand-name">RosterHQ</div>
            <div className="brand-caption">Operations command</div>
          </div>
        </div>
        <div className="side-section-label">Workspace</div>
        <nav className="side-nav">
          <NavButton page="overview" current={page} onClick={setPage} icon={<LayoutDashboard size={17} />}>Overview</NavButton>
          <NavButton page="roster" current={page} onClick={setPage} icon={<CalendarDays size={17} />}>Roster</NavButton>
          <NavButton page="coverage" current={page} onClick={setPage} icon={<Activity size={17} />}>Daily coverage</NavButton>
          <NavButton page="people" current={page} onClick={setPage} icon={<Users size={17} />}>People</NavButton>
          {user.role === "manager" && (
            <NavButton page="master" current={page} onClick={setPage} icon={<Database size={17} />}>Master data</NavButton>
          )}
        </nav>
        <div className="sidebar-bottom">
          <div>
            <div className="identity-name">{user.displayName}</div>
            <div className="identity-role">{user.role.replaceAll("_", " ")}</div>
          </div>
          <button type="button" className="sidebar-logout" onClick={() => void logout()} disabled={busy === "logout"}>
            <LogOut size={15} /> Sign out
          </button>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div>
            <p className="topbar-title">{title.title}</p>
            <p className="topbar-subtitle">{title.subtitle}</p>
          </div>
          <div className="topbar-actions">
            <NotificationsMenu
              onOpen={(href) => {
                const notificationMonth = href.match(/^\/roster\/(\d{4}-\d{2})$/)?.[1];
                if (notificationMonth) setMonth(notificationMonth);
                setPage("roster");
              }}
            />
            <label className="sr-only" htmlFor="month-select">Roster month</label>
            <input
              id="month-select"
              className="control"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value)}
            />
            <button type="button" className="button small" onClick={() => void reload()} disabled={loading} aria-label="Refresh roster data">
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
              <span className="refresh-label">Refresh</span>
            </button>
          </div>
        </header>

        <div className="content">
          {error && <Notice kind="error" onClose={() => setError(null)}>{error}</Notice>}
          {notice && <Notice kind="success" onClose={() => setNotice(null)}>{notice}</Notice>}
          {loading && !master ? (
            <div className="panel loading-state" role="status">Loading roster and master data…</div>
          ) : !master ? (
            <div className="panel empty-state">
              <AlertCircle size={25} />
              <h2>Roster data could not be loaded</h2>
              <p>{error ?? "The API is unavailable. Check the Worker and database setup."}</p>
              <button type="button" className="button primary" onClick={() => void reload()}>Try again</button>
            </div>
          ) : (
            <>
              {page === "overview" && (
                <OverviewPage
                  month={month}
                  master={master}
                  roster={roster}
                  input={inputState?.input ?? null}
                  onGenerate={generate}
                  busy={busy === "generate"}
                  onNavigate={setPage}
                  manager={user.role === "manager"}
                />
              )}
              {page === "roster" && (
                <RosterPage
                  month={month}
                  master={master}
                  roster={roster}
                  input={inputState?.input ?? null}
                  role={user.role}
                  podId={user.podId}
                  canEdit={roster?.status !== "published"}
                  onGenerate={generate}
                  onPublish={publish}
                  onEdit={saveManual}
                  onFindBackups={findBackups}
                  onApplyFix={applyFix}
                  busy={busy}
                />
              )}
              {page === "coverage" && (
                <CoveragePage month={month} master={master} roster={roster} input={inputState?.input ?? null} />
              )}
              {page === "people" && <PeoplePage master={master} roster={roster} />}
              {page === "master" && user.role === "manager" && (
                <MasterPage master={master} onSave={saveMaster} onDelete={removeMaster} busy={busy} />
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function NotificationsMenu({ onOpen }: { onOpen: (href: string) => void }) {
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const unreadCount = notifications.filter((notification) => !notification.readAt).length;
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await apiRequest<{ notifications: UserNotification[] }>("/api/notifications");
      setNotifications(response.notifications);
      setError(null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not load notifications.");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 30_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const openNotification = async (notification: UserNotification) => {
    if (!notification.readAt) {
      try {
        await apiRequest(`/api/notifications/${encodeURIComponent(notification.id)}/read`, {
          method: "POST",
        });
        setNotifications((current) =>
          current.map((item) =>
            item.id === notification.id
              ? { ...item, readAt: new Date().toISOString() }
              : item,
          ),
        );
      } catch (requestError) {
        setError(requestError instanceof Error ? requestError.message : "Could not mark notification read.");
        return;
      }
    }
    onOpen(notification.href);
    setOpen(false);
  };
  return (
    <div className="notification-menu">
      <button
        type="button"
        className="button small notification-trigger"
        aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell size={15} />
        <span className="notification-label">Notifications</span>
        {unreadCount > 0 && <span className="notification-count">{unreadCount > 9 ? "9+" : unreadCount}</span>}
      </button>
      {open && (
        <section className="notification-popover" aria-label="Notifications">
          <div className="notification-popover-heading">
            <strong>Notifications</strong>
            <button type="button" className="text-button" onClick={() => void refresh()} disabled={loading}>
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
          {error && <p className="notification-error" role="alert">{error}</p>}
          {loading && notifications.length === 0 ? (
            <div className="empty-inline" role="status">Loading notifications…</div>
          ) : notifications.length === 0 ? (
            <div className="empty-inline">No notifications yet.</div>
          ) : (
            <div className="notification-list">
              {notifications.map((notification) => (
                <button
                  type="button"
                  className={`notification-item ${notification.readAt ? "read" : "unread"}`}
                  key={notification.id}
                  onClick={() => void openNotification(notification)}
                >
                  <span className="notification-item-title">{notification.title}</span>
                  <span className="notification-item-body">{notification.body}</span>
                  <span className="notification-item-date">{formatTimestamp(notification.createdAt)}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function NavButton({
  page,
  current,
  onClick,
  icon,
  children,
}: {
  page: Page;
  current: Page;
  onClick: (page: Page) => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-current={page === current ? "page" : undefined}
      onClick={() => onClick(page)}
    >
      {icon}
      {children}
    </button>
  );
}

function LoginScreen({
  onLogin,
  busy,
  error,
}: {
  onLogin: (username: string, password: string) => Promise<void>;
  busy: boolean;
  error: string | null;
}) {
  const [username, setUsername] = useState("manager");
  const [password, setPassword] = useState("");
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void onLogin(username.trim(), password);
  };
  return (
    <main className="login-shell">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-brand">
          <div className="brand-mark">R</div>
          <span>RosterHQ</span>
        </div>
        <div className="login-icon"><ShieldCheck size={23} /></div>
        <h1 id="login-title">Welcome back</h1>
        <p className="login-copy">Sign in to manage operational coverage and team schedules.</p>
        {error && <Notice kind="error">{error}</Notice>}
        <form className="login-form" onSubmit={submit}>
          <div className="field">
            <label htmlFor="username">Username</label>
            <input id="username" className="control" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} required />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" className="control" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
          </div>
          <button type="submit" className="button primary login-submit" disabled={busy}>
            {busy ? "Signing in…" : "Sign in securely"}
          </button>
        </form>
        <div className="login-foot"><LockKeyhole size={13} /> Signed session · manager and pod lead roles</div>
      </section>
    </main>
  );
}

function Notice({
  kind,
  onClose,
  children,
}: {
  kind: "error" | "success" | "info";
  onClose?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className={`notice ${kind}`} role={kind === "error" ? "alert" : "status"} aria-live="polite">
      {kind === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
      <div>{children}</div>
      {onClose && (
        <button type="button" className="icon-button notice-close" aria-label="Dismiss message" onClick={onClose}>
          <X size={15} />
        </button>
      )}
    </div>
  );
}

function OverviewPage({
  month,
  master,
  roster,
  input,
  onGenerate,
  busy,
  onNavigate,
  manager,
}: {
  month: string;
  master: MasterData;
  roster: RosterState | null;
  input: RosterInput | null;
  onGenerate: () => Promise<void>;
  busy: boolean;
  onNavigate: (page: Page) => void;
  manager: boolean;
}) {
  const stats = useMemo(() => computeStats(master, roster, input, month), [master, roster, input, month]);
  const conflicts = roster?.conflicts ?? [];
  const missingRoster = !roster?.rosterId;
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>Good planning starts with coverage.</h1>
          <p>{formatMonth(month)} · {master.employees.length} employees · {master.brands.length} brands in scope</p>
        </div>
        <div className="toolbar">
          {manager && (
            <button type="button" className="button primary" onClick={() => void onGenerate()} disabled={busy}>
              <RefreshCw size={15} className={busy ? "animate-spin" : ""} />
              {busy ? "Generating…" : missingRoster ? "Generate draft" : "Regenerate draft"}
            </button>
          )}
          <button type="button" className="button" onClick={() => onNavigate("roster")}>
            Open roster <ArrowUpRight size={14} />
          </button>
        </div>
      </div>
      {missingRoster && (
        <div className="notice" style={{ marginBottom: 16 }}>
          <CalendarDays size={16} />
          <span>No roster exists for {month}. Generate a draft to review coverage and resolve gaps.</span>
        </div>
      )}
      <div className="stats-grid">
        <StatCard label="Coverage" value={`${stats.coveragePercent}%`} footnote="Required employee slots filled" icon={<Activity size={17} />} />
        <StatCard label="Open hard conflicts" value={String(stats.hardConflicts)} footnote="Gaps and rule violations" icon={<AlertCircle size={17} />} />
        <StatCard label="Overloaded people" value={String(stats.overloadedEmployees)} footnote="Daily capacity exceeded" icon={<Users size={17} />} />
        <StatCard label="Sunday-off fairness" value={stats.fairnessLabel} footnote="Spread of monthly Sunday offs" icon={<CalendarDays size={17} />} />
      </div>
      <div className="dashboard-grid">
        <section className="panel">
          <div className="panel-heading">
            <div><h2>Coverage health</h2><p>Demand follows each brand process operating calendar.</p></div>
            <button type="button" className="button small" onClick={() => onNavigate("coverage")}>View daily</button>
          </div>
          <CoverageBars master={master} roster={roster} input={input} month={month} />
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div><h2>Conflicts to review</h2><p>Hard rules are never hidden by preferences.</p></div>
            <span className={`status-pill ${stats.hardConflicts ? "hard" : "ok"}`}>{stats.hardConflicts} hard</span>
          </div>
          {conflicts.length === 0 ? (
            <div className="empty-inline"><CheckCircle2 size={17} /> No conflicts in the current draft.</div>
          ) : (
            <ConflictList conflicts={conflicts.slice(0, 5)} />
          )}
          {conflicts.length > 5 && (
            <button type="button" className="text-button" onClick={() => onNavigate("roster")}>
              Review all {conflicts.length} conflicts
            </button>
          )}
        </section>
      </div>
    </>
  );
}

function StatCard({
  label,
  value,
  footnote,
  icon,
}: {
  label: string;
  value: string;
  footnote: string;
  icon: React.ReactNode;
}) {
  return (
    <section className="stat-card">
      <span className="stat-icon">{icon}</span>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      <div className="stat-footnote">{footnote}</div>
    </section>
  );
}

function computeStats(
  master: MasterData,
  roster: RosterState | null,
  input: RosterInput | null,
  month: string,
) {
  let required = 0;
  let covered = 0;
  if (input) {
    for (const date of monthDates(month)) {
      for (const process of input.processes) {
        if (!operates(process, date, input.holidays)) continue;
        required += minimumForDate(process, date);
        covered += new Set(
          roster?.entries
            .filter(
              (entry) =>
                entry.date === date &&
                entry.status === "work" &&
                entry.processIds.includes(process.id),
            )
            .map((entry) => entry.employeeId),
        ).size;
      }
    }
  }
  const sundayOffs = new Map<string, number>();
  for (const entry of roster?.entries ?? []) {
    if (entry.status === "off" && new Date(`${entry.date}T00:00:00.000Z`).getUTCDay() === 0) {
      sundayOffs.set(entry.employeeId, (sundayOffs.get(entry.employeeId) ?? 0) + 1);
    }
  }
  const values = [...sundayOffs.values()];
  const average = values.length ? values.reduce((sum, item) => sum + item, 0) / values.length : 0;
  const spread = values.length
    ? Math.sqrt(values.reduce((sum, item) => sum + (item - average) ** 2, 0) / values.length)
    : 0;
  return {
    coveragePercent: required ? Math.min(100, Math.round((covered / required) * 100)) : 0,
    hardConflicts: roster?.conflicts.filter((item) => item.severity === "hard").length ?? 0,
    overloadedEmployees: new Set(
      roster?.conflicts
        .filter((item) => item.reason.includes("workload units against"))
        .map((item) => item.employeeId)
        .filter((id): id is string => id !== null),
    ).size,
    fairnessLabel: spread < 0.6 ? "Balanced" : spread < 1.2 ? "Watch" : "Uneven",
    teams: master.pods.length,
  };
}

function CoverageBars({
  master,
  roster,
  input,
  month,
}: {
  master: MasterData;
  roster: RosterState | null;
  input: RosterInput | null;
  month: string;
}) {
  const rows = master.brands.slice(0, 8).map((brand) => {
    const brandProcesses = input?.processes.filter((process) => process.brandId === brand.id) ?? [];
    let required = 0;
    let covered = 0;
    if (input) {
      for (const date of monthDates(month)) {
        for (const process of brandProcesses) {
          if (!operates(process, date, input.holidays)) continue;
          required += minimumForDate(process, date);
          covered += new Set(
            roster?.entries
              .filter(
                (entry) =>
                  entry.date === date &&
                  entry.status === "work" &&
                  entry.processIds.includes(process.id),
              )
              .map((entry) => entry.employeeId),
          ).size;
        }
      }
    }
    return { name: text(brand.name), percent: required ? Math.round((covered / required) * 100) : 0 };
  });
  if (!rows.length) return <div className="empty-inline">Add brands and processes to see coverage.</div>;
  return (
    <div className="bar-list">
      {rows.map((row) => (
        <div className="bar-row" key={row.name}>
          <div className="bar-label"><span>{row.name}</span><strong>{row.percent}%</strong></div>
          <div className="progress-track" role="progressbar" aria-label={`${row.name} coverage`} aria-valuenow={row.percent} aria-valuemin={0} aria-valuemax={100}>
            <span className={row.percent < 100 ? "progress-fill gap" : "progress-fill"} style={{ width: `${Math.min(100, row.percent)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function ConflictList({ conflicts }: { conflicts: Conflict[] }) {
  return (
    <div className="conflict-list">
      {conflicts.map((conflict, index) => (
        <article className={`conflict-item ${conflict.severity === "warning" ? "warning" : ""}`} key={`${conflict.date}-${conflict.processId}-${conflict.employeeId}-${index}`}>
          <div className="conflict-title">{conflict.reason}</div>
          <div className="conflict-meta">
            {conflict.date} · {conflict.brand ?? "Company"}{conflict.process ? ` · ${conflict.process}` : ""}{conflict.employee ? ` · ${conflict.employee}` : ""}
          </div>
          <div className="conflict-fix"><strong>Suggested fix:</strong> {conflict.suggestedFix}</div>
        </article>
      ))}
    </div>
  );
}

function BackupPanel({
  conflicts,
  input,
  recommendations,
  target,
  loading,
  busy,
  lastDiff,
  onFind,
  onApply,
}: {
  conflicts: Conflict[];
  input: RosterInput | null;
  recommendations: BackupRecommendation[];
  target: { date: string; processId: string } | null;
  loading: boolean;
  busy: boolean;
  lastDiff: RosterDiff | null;
  onFind: (date: string, processId: string) => Promise<void>;
  onApply: (date: string, processId: string, employeeId: string) => Promise<void>;
}) {
  const [actionError, setActionError] = useState<string | null>(null);
  const gaps = conflicts.filter(
    (conflict) =>
      conflict.processId !== null &&
      conflict.reason.includes("distinct employees"),
  );
  const describe = (entry: RosterEntry) => {
    const employee = input?.employees.find((item) => item.id === entry.employeeId);
    const processNames = entry.processIds
      .map((id) => input?.processes.find((process) => process.id === id)?.processName)
      .filter((name): name is string => Boolean(name));
    return `${employee?.name ?? entry.employeeId}: ${entry.status}${processNames.length ? ` · ${processNames.join(", ")}` : ""}`;
  };
  return (
    <section className="panel backup-panel">
      <div className="panel-heading">
        <div><h2>Backup recommendations</h2><p>Recommendations are ranked by eligibility, available capacity, shift fit, and Sunday fairness.</p></div>
        <span className="status-pill">{gaps.length} coverage gap(s)</span>
      </div>
      {actionError && <Notice kind="error">{actionError}</Notice>}
      {lastDiff && (
        <div className="diff-card" role="status" aria-live="polite">
          <div className="diff-title"><CheckCircle2 size={15} /> Backup applied · before / after</div>
          <div className="diff-columns">
            <div><strong>Before</strong>{lastDiff.before.map((entry) => <span key={entry.employeeId}>{describe(entry)}</span>)}</div>
            <div><strong>After</strong>{lastDiff.after.map((entry) => <span key={entry.employeeId}>{describe(entry)}</span>)}</div>
          </div>
        </div>
      )}
      <div className="gap-list">
        {gaps.slice(0, 10).map((conflict, index) => {
          const process = input?.processes.find((item) => item.id === conflict.processId);
          const isTarget =
            target?.date === conflict.date && target.processId === conflict.processId;
          return (
            <article className="gap-row" key={`${conflict.date}-${conflict.processId}-${index}`}>
              <div className="gap-main">
                <strong>{process ? `${process.brandName} · ${process.processName}` : conflict.process}</strong>
                <span>{conflict.date} · {conflict.reason}</span>
              </div>
              <button
                type="button"
                className="button small"
                onClick={() => {
                  setActionError(null);
                  void onFind(conflict.date, conflict.processId!).catch((error: unknown) => {
                    setActionError(error instanceof Error ? error.message : "Could not rank backups.");
                  });
                }}
              >
                {loading && isTarget ? "Ranking…" : "Find backups"}
              </button>
              {isTarget && (
                <div className="recommendation-list">
                  {loading ? (
                    <div className="empty-inline" role="status">Checking capacity, shifts, leave, weekly off, and fairness…</div>
                  ) : recommendations.length === 0 ? (
                    <div className="notice error">
                      <AlertCircle size={15} />
                      <span>No backup is assigned to this process. Add a primary/backup assignment, then confirm the candidate has free capacity and a non-overlapping shift.</span>
                    </div>
                  ) : recommendations.map((recommendation) => (
                    <div className="recommendation-card" key={recommendation.employeeId}>
                      <div className="recommendation-heading">
                        <div>
                          <strong>{recommendation.employeeName}</strong>
                          <span>{recommendation.eligible ? "Eligible" : "Not eligible"} · {recommendation.freeCapacity} free workload · Sunday score {recommendation.fairnessScore}</span>
                        </div>
                        <span className={`status-pill ${recommendation.eligible ? "ok" : "hard"}`}>
                          {recommendation.eligible ? "Ready" : "Blocked"}
                        </span>
                      </div>
                      <ul className="reason-list">
                        {recommendation.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                        {recommendation.ruleBreaks.map((reason) => <li className="reason-break" key={reason}>{reason}</li>)}
                      </ul>
                      <button
                        type="button"
                        className="button primary small"
                        disabled={!recommendation.eligible || busy}
                        onClick={() => {
                          setActionError(null);
                          void onApply(conflict.date, conflict.processId!, recommendation.employeeId).catch((error: unknown) => {
                            setActionError(error instanceof Error ? error.message : "Could not apply this backup.");
                          });
                        }}
                      >
                        Apply fix
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </article>
          );
        })}
        {gaps.length > 10 && <p className="helper-text">Showing 10 of {gaps.length} gaps. Resolve the visible high-impact dates, then refresh recommendations.</p>}
      </div>
    </section>
  );
}

function RosterPage({
  month,
  master,
  roster,
  input,
  role,
  podId,
  canEdit,
  onGenerate,
  onPublish,
  onEdit,
  onFindBackups,
  onApplyFix,
  busy,
}: {
  month: string;
  master: MasterData;
  roster: RosterState | null;
  input: RosterInput | null;
  role: SessionUser["role"];
  podId: string | null;
  canEdit: boolean;
  onGenerate: () => Promise<void>;
  onPublish: () => Promise<void>;
  onEdit: (employeeId: string, date: string, values: { status: RosterEntry["status"]; processIds: string[]; locked?: boolean }) => Promise<void>;
  onFindBackups: (date: string, processId: string) => Promise<BackupRecommendation[]>;
  onApplyFix: (date: string, processId: string, employeeId: string) => Promise<RepairResponse>;
  busy: string | null;
}) {
  const [view, setView] = useState<RosterView>("company");
  const [selectedPod, setSelectedPod] = useState(podId ?? "");
  const [selectedEmployee, setSelectedEmployee] = useState("");
  const [selectedBrand, setSelectedBrand] = useState("");
  const [selectedProcess, setSelectedProcess] = useState("");
  const [selectedDate, setSelectedDate] = useState(`${month}-01`);
  const [selectedCell, setSelectedCell] = useState<{ employeeId: string; date: string } | null>(null);
  const [showConflicts, setShowConflicts] = useState(true);
  const [recommendationTarget, setRecommendationTarget] = useState<{ date: string; processId: string } | null>(null);
  const [recommendations, setRecommendations] = useState<BackupRecommendation[]>([]);
  const [loadingRecommendations, setLoadingRecommendations] = useState(false);
  const [lastDiff, setLastDiff] = useState<RosterDiff | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const dates = useMemo(() => monthDates(month), [month]);
  useEffect(() => {
    setSelectedDate(`${month}-01`);
  }, [month]);
  const employees = input?.employees ?? [];
  const processes = input?.processes ?? [];
  const entryMap = new Map(
    (roster?.entries ?? []).map((entry) => [`${entry.employeeId}|${entry.date}`, entry]),
  );
  const filteredEmployees = employees.filter((employee) => {
    if (view === "pod" && selectedPod && employee.podId !== selectedPod) return false;
    if (view === "employee" && selectedEmployee && employee.id !== selectedEmployee) return false;
    if (role === "pod_lead" && podId && employee.podId !== podId) return false;
    return true;
  });
  const conflictCounts = new Map<string, number>();
  for (const conflict of roster?.conflicts ?? []) {
    if (conflict.employeeId) {
      conflictCounts.set(
        `${conflict.employeeId}|${conflict.date}`,
        (conflictCounts.get(`${conflict.employeeId}|${conflict.date}`) ?? 0) + 1,
      );
    }
  }
  const filteredProcesses = processes.filter((process) => {
    if (view === "brand" && selectedBrand && process.brandId !== selectedBrand) return false;
    if (view === "process" && selectedProcess && process.id !== selectedProcess) return false;
    return true;
  });

  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{formatMonth(month)} roster</h1>
          <p>
            {roster?.status === "published" ? "Published version" : "Draft version"} {roster?.version ?? 0}
            {" · "}Hard conflicts: {roster?.conflicts.filter((item) => item.severity === "hard").length ?? 0}
          </p>
        </div>
        <div className="toolbar">
          {role === "manager" && (
            <button type="button" className="button" onClick={() => setShowHistory((value) => !value)}>
              <FileClock size={14} /> {showHistory ? "Hide history" : "Version history & audit"}
            </button>
          )}
          {roster?.rosterId && input && (
            <button type="button" className="button" onClick={() => {
              const csv = rosterCsv({
                entries: roster.entries,
                employees: input.employees,
                processes: input.processes.map((process) => ({
                  id: process.id,
                  brandName: process.brandName,
                  processName: process.processName,
                })),
                pods: master.pods
                  .filter((pod): pod is MasterRow & { id: string; name: string } =>
                    typeof pod.id === "string" && typeof pod.name === "string",
                  )
                  .map((pod) => ({ id: pod.id, name: pod.name })),
              });
              const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = `roster-${month}.csv`;
              link.click();
              URL.revokeObjectURL(url);
            }}>
              Export CSV
            </button>
          )}
          {role === "manager" && (
            <button type="button" className="button" onClick={() => void onGenerate()} disabled={busy === "generate" || roster?.status === "published"}>
              <RefreshCw size={14} className={busy === "generate" ? "animate-spin" : ""} />
              {busy === "generate" ? "Generating…" : "Generate draft"}
            </button>
          )}
          {role === "manager" && roster?.rosterId && roster.status !== "published" && (
            <button type="button" className="button primary" onClick={() => void onPublish()} disabled={busy === "publish"}>
              <ShieldCheck size={14} /> Publish
            </button>
          )}
        </div>
      </div>
      <div className="toolbar">
        <div className="field-inline">
          <label htmlFor="roster-view">View</label>
          <select id="roster-view" className="control" value={view} onChange={(event) => setView(event.target.value as RosterView)}>
            <option value="company">Company month</option>
            <option value="pod">Pod</option>
            <option value="employee">Employee</option>
            <option value="brand">Brand coverage</option>
            <option value="process">Process</option>
            <option value="date">Who works on a date</option>
          </select>
        </div>
        {view === "pod" && (
          <div className="field-inline">
            <label htmlFor="pod-filter">Pod</label>
            <select id="pod-filter" className="control" value={selectedPod} onChange={(event) => setSelectedPod(event.target.value)}>
              {master.pods.map((pod) => <option value={text(pod.id)} key={text(pod.id)}>{text(pod.name)}</option>)}
            </select>
          </div>
        )}
        {view === "employee" && (
          <div className="field-inline">
            <label htmlFor="employee-filter">Employee</label>
            <select id="employee-filter" className="control" value={selectedEmployee} onChange={(event) => setSelectedEmployee(event.target.value)}>
              <option value="">All employees</option>
              {employees.map((employee) => <option value={employee.id} key={employee.id}>{employee.name}</option>)}
            </select>
          </div>
        )}
        {view === "brand" && (
          <div className="field-inline">
            <label htmlFor="brand-filter">Brand</label>
            <select id="brand-filter" className="control" value={selectedBrand} onChange={(event) => setSelectedBrand(event.target.value)}>
              <option value="">All brands</option>
              {master.brands.map((brand) => <option value={text(brand.id)} key={text(brand.id)}>{text(brand.name)}</option>)}
            </select>
          </div>
        )}
        {view === "process" && (
          <div className="field-inline">
            <label htmlFor="process-filter">Process</label>
            <select id="process-filter" className="control" value={selectedProcess} onChange={(event) => setSelectedProcess(event.target.value)}>
              <option value="">All processes</option>
              {processes.map((process) => <option value={process.id} key={process.id}>{process.processName}</option>)}
            </select>
          </div>
        )}
        {(view === "date" || view === "brand" || view === "process") && (
          <div className="field-inline">
            <label htmlFor="coverage-date">Date</label>
            <input id="coverage-date" className="control" type="date" value={selectedDate} min={`${month}-01`} max={dates.at(-1)} onChange={(event) => setSelectedDate(event.target.value)} />
          </div>
        )}
        {roster?.status && <span className={`status-pill ${roster.status === "published" ? "ok" : ""}`}>{roster.status} · v{roster.version}</span>}
      </div>

      {!roster?.rosterId ? (
        <div className="panel empty-state">
          <CalendarDays size={27} />
          <h2>No roster for {formatMonth(month)}</h2>
          <p>A manager can generate a draft. The engine schedules eligible primaries first, then backups, and leaves every unfilled demand visible.</p>
          {role === "manager" && <button type="button" className="button primary" onClick={() => void onGenerate()} disabled={busy === "generate"}>Generate draft</button>}
        </div>
      ) : view === "brand" || view === "process" || view === "date" ? (
        <CoverageBoard
          date={selectedDate}
          processes={filteredProcesses}
          input={input}
          roster={roster}
          brandFilter={view === "brand" ? selectedBrand : ""}
          processFilter={view === "process" ? selectedProcess : ""}
        />
      ) : (
        <div className="panel grid-panel">
          <div className="grid-scroll" role="region" aria-label="Roster month grid" tabIndex={0}>
            <table className="roster-table">
              <thead>
                <tr>
                  <th scope="col">Employee</th>
                  {dates.map((date) => {
                    const isWeekend = ["sun", "sat"].includes(weekday(date));
                    return (
                      <th scope="col" className={isWeekend ? "day-head weekend" : "day-head"} key={date}>
                        <span className="day-number">{Number(date.slice(8))}</span>
                        <span className="day-name">{weekday(date)}</span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((employee) => (
                  <tr key={employee.id}>
                    <td>
                      <div className="employee-grid-name">
                        <strong>{employee.name}</strong>
                        <span>{text(master.pods.find((pod) => pod.id === employee.podId)?.name)}</span>
                      </div>
                    </td>
                    {dates.map((date) => {
                      const entry = entryMap.get(`${employee.id}|${date}`);
                      const hasGap = (roster.conflicts ?? []).some(
                        (conflict) =>
                          conflict.date === date &&
                          conflict.severity === "hard" &&
                          (conflict.employeeId === employee.id || conflict.employeeId === null),
                      );
                      const status = entry?.status ?? "unassigned";
                      const processNames = (entry?.processIds ?? [])
                        .map((id) => processes.find((process) => process.id === id)?.processName)
                        .filter((name): name is string => Boolean(name));
                      const canEditEmployee =
                        canEdit &&
                        (role === "manager" || employee.podId === podId) &&
                        Boolean(roster?.status && roster.status !== "published");
                      const cellLabel = `${employee.name}, ${date}, ${entry?.status ?? "missing"}${processNames.length ? `, ${processNames.join(", ")}` : ""}${entry?.locked ? ", locked" : ""}`;
                      return (
                        <td key={date}>
                          <button
                            type="button"
                            className={`roster-cell ${status === "work" ? "work" : status === "leave" ? "leave" : status === "off" ? "off" : "gap"} ${entry?.locked ? "locked" : ""}`}
                            aria-label={cellLabel}
                            title={cellLabel}
                            disabled={!canEditEmployee || (entry?.locked === true && role !== "manager")}
                            onClick={() => setSelectedCell({ employeeId: employee.id, date })}
                          >
                            {entry?.locked && <LockKeyhole size={10} />}
                            {status === "work"
                              ? processNames.map((name) => name.slice(0, 3)).join(", ") || "Work"
                              : status === "leave"
                                ? "Leave"
                                : status === "off"
                                  ? "Off"
                                  : hasGap
                                    ? "Gap"
                                    : "Off"}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid-legend" aria-label="Roster status legend">
            <span><i className="legend-dot work" /> Working</span>
            <span><i className="legend-dot off" /> Off</span>
            <span><i className="legend-dot leave" /> Leave</span>
            <span><i className="legend-dot gap" /> Coverage gap</span>
            <span><LockKeyhole size={12} /> Locked</span>
          </div>
        </div>
      )}

      {showConflicts && (roster?.conflicts.length ?? 0) > 0 && (
        <section className="panel conflicts-panel">
          <div className="panel-heading">
            <div><h2>Validation results</h2><p>Every conflict includes the date, work area, reason, and a suggested fix.</p></div>
            <button type="button" className="icon-button" aria-label="Hide validation results" onClick={() => setShowConflicts(false)}><X size={15} /></button>
          </div>
          <ConflictList conflicts={roster?.conflicts ?? []} />
        </section>
      )}
      {showHistory && role === "manager" && (
        <HistoryPanel month={month} />
      )}

      {roster?.conflicts.some((conflict) => conflict.processId && conflict.reason.includes("distinct employees")) && (
        <BackupPanel
          conflicts={roster.conflicts}
          input={input}
          recommendations={recommendations}
          target={recommendationTarget}
          loading={loadingRecommendations}
          busy={busy === "repair"}
          lastDiff={lastDiff}
          onFind={async (date, processId) => {
            setRecommendationTarget({ date, processId });
            setRecommendations([]);
            setLoadingRecommendations(true);
            try {
              const results = await onFindBackups(date, processId);
              setRecommendations(results);
            } finally {
              setLoadingRecommendations(false);
            }
          }}
          onApply={async (date, processId, employeeId) => {
            const result = await onApplyFix(date, processId, employeeId);
            setLastDiff(result.diff);
            setRecommendationTarget(null);
            setRecommendations([]);
          }}
        />
      )}

      {selectedCell && input && roster && (
        <CellEditor
          employee={employees.find((employee) => employee.id === selectedCell.employeeId)!}
          date={selectedCell.date}
          input={input}
          roster={roster}
          onClose={() => setSelectedCell(null)}
          onSave={async (values) => {
            await onEdit(selectedCell.employeeId, selectedCell.date, values);
            setSelectedCell(null);
          }}
        />
      )}
    </>
  );
}

function HistoryPanel({ month }: { month: string }) {
  const [history, setHistory] = useState<RosterHistoryResponse | null>(null);
  const [globalAudit, setGlobalAudit] = useState<GlobalAuditResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      apiRequest<RosterHistoryResponse>(`/api/rosters/${encodeURIComponent(month)}/history`),
      apiRequest<GlobalAuditResponse>("/api/audit"),
    ])
      .then(([monthHistory, audit]) => {
        if (!active) return;
        setHistory(monthHistory);
        setGlobalAudit(audit);
      })
      .catch((requestError: unknown) => {
        if (active) {
          setError(requestError instanceof Error ? requestError.message : "Could not load roster history.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [month]);

  return (
    <section className="panel history-panel" aria-label="Roster version history and audit trail">
      <div className="panel-heading">
        <div><h2>Version history & audit</h2><p>Published snapshots and recent recorded changes. Audit payloads are abbreviated for display.</p></div>
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {loading ? (
        <div className="loading-state" role="status">Loading audit history…</div>
      ) : (
        <div className="history-grid">
          <div className="history-column">
            <h3>Published versions · {month}</h3>
            {history?.versions.length ? history.versions.map((version) => (
              <article className="history-item" key={version.version}>
                <div className="history-item-heading">
                  <strong>Version {version.version}</strong>
                  <span>{formatTimestamp(version.createdAt)}</span>
                </div>
                <div className="history-detail">Published by {version.publishedByName ?? "Former user"}</div>
                {version.overrideReason && <div className="history-override"><strong>Override reason:</strong> {version.overrideReason}</div>}
              </article>
            )) : <div className="empty-inline">No published snapshots for this month yet.</div>}
          </div>
          <div className="history-column">
            <h3>Recent audit events</h3>
            {globalAudit?.entries.length ? globalAudit.entries.slice(0, 30).map((event) => (
              <article className="history-item" key={event.id}>
                <div className="history-item-heading">
                  <strong>{event.action.replaceAll(".", " ")}</strong>
                  <span>{formatTimestamp(event.createdAt)}</span>
                </div>
                <div className="history-detail">{event.actorName ?? "Former user"} · {event.entityType} · {event.entityId}</div>
                {(event.beforeJson || event.afterJson) && (
                  <details className="audit-detail">
                    <summary>Show before / after details</summary>
                    <div><strong>Before</strong><pre>{event.beforeJson ?? "No previous value"}</pre></div>
                    <div><strong>After</strong><pre>{event.afterJson ?? "No value after change"}</pre></div>
                  </details>
                )}
              </article>
            )) : <div className="empty-inline">No audit entries yet.</div>}
          </div>
        </div>
      )}
    </section>
  );
}

function formatTimestamp(value: string) {
  const parsed = new Date(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
  return Number.isNaN(parsed.getTime())
    ? value
    : new Intl.DateTimeFormat("en", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(parsed);
}

function CellEditor({
  employee,
  date,
  input,
  roster,
  onClose,
  onSave,
}: {
  employee: Employee;
  date: string;
  input: RosterInput;
  roster: RosterState;
  onClose: () => void;
  onSave: (values: { status: RosterEntry["status"]; processIds: string[]; locked?: boolean }) => Promise<void>;
}) {
  const current = roster.entries.find((entry) => entry.employeeId === employee.id && entry.date === date);
  const [status, setStatus] = useState<RosterEntry["status"]>(current?.status ?? "off");
  const [processIds, setProcessIds] = useState<string[]>(current?.processIds ?? []);
  const [locked, setLocked] = useState(current?.locked ?? false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const proposed = roster.entries.map((entry) =>
    entry.employeeId === employee.id && entry.date === date
      ? { ...entry, status, processIds, locked }
      : entry,
  );
  const preview = validateRoster({ ...input, entries: proposed });
  const dateConflicts = preview.filter((conflict) => conflict.date === date);
  const availableProcesses = input.processes.filter(
    (process) =>
      input.assignments.some(
        (assignment) =>
          assignment.employeeId === employee.id && assignment.processId === process.id,
      ) &&
      operates(process, date, input.holidays),
  );
  const toggleProcess = (processId: string) => {
    setProcessIds((previous) =>
      previous.includes(processId)
        ? previous.filter((id) => id !== processId)
        : [...previous, processId],
    );
  };
  const submit = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await onSave({ status, processIds: status === "work" ? processIds : [], locked });
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Could not save this cell.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="cell-editor-title">
        <div className="modal-header">
          <div><h2 id="cell-editor-title">Edit roster cell</h2><p>{employee.name} · {date} · {text(input.employees.find((item) => item.id === employee.id)?.podId)}</p></div>
          <button type="button" className="icon-button" aria-label="Close cell editor" onClick={onClose}><X size={17} /></button>
        </div>
        <div className="modal-body">
          {saveError && <Notice kind="error">{saveError}</Notice>}
          <div className="form-grid">
            <div className="field">
              <label htmlFor="cell-status">Status</label>
              <select id="cell-status" className="control" value={status} onChange={(event) => setStatus(event.target.value as RosterEntry["status"])}>
                <option value="work">Working</option>
                <option value="off">Weekly off</option>
                <option value="leave">Leave</option>
              </select>
            </div>
            <label className="checkbox-field">
              <input type="checkbox" checked={locked} onChange={(event) => setLocked(event.target.checked)} />
              Lock this cell after saving
            </label>
          </div>
          {status === "work" && (
            <fieldset className="fieldset">
              <legend>Covered processes</legend>
              {availableProcesses.length === 0 ? (
                <div className="empty-inline">No assigned process is operating on this date.</div>
              ) : (
                <div className="process-options">
                  {availableProcesses.map((process) => (
                    <label className="process-option" key={process.id}>
                      <input type="checkbox" checked={processIds.includes(process.id)} onChange={() => toggleProcess(process.id)} />
                      <span>
                        {process.brandName} · {process.processName}
                        <small>{assignmentRoleLabel(input, employee.id, process.id)} · {process.workloadUnits} workload · {formatShift(process)}</small>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </fieldset>
          )}
          <div className={dateConflicts.some((conflict) => conflict.severity === "hard") ? "notice error" : "notice success"}>
            {dateConflicts.some((conflict) => conflict.severity === "hard")
              ? <AlertCircle size={15} />
              : <CheckCircle2 size={15} />}
            <span>
              Instant validation: {dateConflicts.filter((conflict) => conflict.severity === "hard").length} hard conflict(s) on this date.
              {dateConflicts[0] ? ` ${dateConflicts[0].reason}` : " No hard rule is broken."}
            </span>
          </div>
          <p className="helper-text">Draft gaps can remain visible for repair. Managers must explicitly unlock a locked cell; approved leave can never be overridden.</p>
        </div>
        <div className="modal-footer">
          <button type="button" className="button" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="button primary" onClick={() => void submit()} disabled={saving || (status === "work" && processIds.length === 0)}>
            {saving ? "Saving…" : "Save and revalidate"}
          </button>
        </div>
      </section>
    </div>
  );
}

function assignmentRoleLabel(input: RosterInput, employeeId: string, processId: string) {
  return input.assignments.find(
    (assignment) => assignment.employeeId === employeeId && assignment.processId === processId,
  )?.role ?? "not assigned";
}

function formatShift(process: BrandProcess) {
  const display = (minute: number) =>
    `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  return `${display(process.shift.start)}–${display(process.shift.end)}`;
}

function CoveragePage({
  month,
  master,
  roster,
  input,
}: {
  month: string;
  master: MasterData;
  roster: RosterState | null;
  input: RosterInput | null;
}) {
  const [date, setDate] = useState(`${month}-01`);
  const [brandId, setBrandId] = useState("");
  useEffect(() => {
    setDate(`${month}-01`);
  }, [month]);
  const activeProcesses = (input?.processes ?? []).filter((process) => !brandId || process.brandId === brandId);
  return (
    <>
      <div className="page-heading">
        <div><h1>Daily operational coverage</h1><p>Operating calendars determine demand. Employee availability determines who can cover it.</p></div>
        <div className="toolbar">
          <div className="field-inline">
            <label htmlFor="daily-date">Date</label>
            <input id="daily-date" type="date" className="control" value={date} min={`${month}-01`} max={monthDates(month).at(-1)} onChange={(event) => setDate(event.target.value)} />
          </div>
          <div className="field-inline">
            <label htmlFor="daily-brand">Brand</label>
            <select id="daily-brand" className="control" value={brandId} onChange={(event) => setBrandId(event.target.value)}>
              <option value="">All brands</option>
              {master.brands.map((brand) => <option key={text(brand.id)} value={text(brand.id)}>{text(brand.name)}</option>)}
            </select>
          </div>
        </div>
      </div>
      {!roster?.rosterId ? (
        <div className="panel empty-state">
          <CalendarDays size={25} /><h2>No roster loaded</h2>
          <p>Generate a draft to see which people are working and where coverage is short.</p>
        </div>
      ) : (
        <CoverageBoard date={date} processes={activeProcesses} input={input} roster={roster} />
      )}
      {roster && <section className="panel"><div className="panel-heading"><div><h2>People working on {date}</h2><p>Each employee is listed once with their actual process coverage.</p></div></div><WorkingPeople date={date} master={master} input={input} roster={roster} /></section>}
    </>
  );
}

function CoverageBoard({
  date,
  processes,
  input,
  roster,
  brandFilter,
  processFilter,
}: {
  date: string;
  processes: BrandProcess[];
  input: RosterInput | null;
  roster: RosterState;
  brandFilter?: string;
  processFilter?: string;
}) {
  if (!input) return <div className="panel empty-state">Roster process data is unavailable.</div>;
  const operating = processes.filter((process) => operates(process, date, input.holidays));
  if (operating.length === 0) {
    return <div className="panel empty-state"><Clock3 size={25} /><h2>No operating demand on {date}</h2><p>These processes are closed under their configured calendars on this date.</p></div>;
  }
  return (
    <div className="panel">
      <div className="panel-heading">
        <div><h2>Required coverage · {date}</h2><p>Minimums require distinct employees; backups count only when actually covering.</p></div>
        <span className="status-pill">{operating.length} operating processes</span>
      </div>
      <div className="coverage-list">
        {operating
          .filter((process) => !brandFilter || process.brandId === brandFilter)
          .filter((process) => !processFilter || process.id === processFilter)
          .map((process) => {
            const assigned = roster.entries.filter(
              (entry) =>
                entry.date === date &&
                entry.status === "work" &&
                entry.processIds.includes(process.id),
            );
            const distinct = new Set(assigned.map((entry) => entry.employeeId)).size;
            const minimum = minimumForDate(process, date);
            return (
              <article className={`coverage-card ${distinct < minimum ? "gap" : ""}`} key={process.id}>
                <div>
                  <div className="coverage-title">{process.brandName} · {process.processName}</div>
                  <div className="coverage-subtitle">{text(process.calendar).replaceAll("_", " ")} · {formatShift(process)}</div>
                </div>
                <span className={`status-pill ${distinct >= minimum ? "ok" : "hard"}`} aria-label={`${distinct} of ${minimum} required employees`}>
                  {distinct} / {minimum} staffed
                </span>
                <div className="coverage-assignees">
                  {assigned.length ? assigned.map((entry) => {
                    const employee = input.employees.find((item) => item.id === entry.employeeId);
                    const role = assignmentRoleLabel(input, entry.employeeId, process.id);
                    return <span className="person-chip" key={entry.employeeId}>{employee?.name ?? entry.employeeId} · {role}</span>;
                  }) : <span className="person-chip">No eligible employee scheduled</span>}
                </div>
              </article>
            );
          })}
      </div>
    </div>
  );
}

function WorkingPeople({
  date,
  master,
  input,
  roster,
}: {
  date: string;
  master: MasterData;
  input: RosterInput | null;
  roster: RosterState;
}) {
  const working = roster.entries.filter((entry) => entry.date === date && entry.status === "work");
  if (working.length === 0) return <div className="empty-inline">No one is working on this date in the selected roster.</div>;
  return (
    <div className="table-wrap">
      <table className="data-table">
        <thead><tr><th>Employee</th><th>Pod</th><th>Processes covered</th><th>Holiday comp-off</th></tr></thead>
        <tbody>
          {working.map((entry) => {
            const employee = master.employees.find((item) => item.id === entry.employeeId);
            const processNames = entry.processIds.map((id) => {
              const process = input?.processes.find((item) => item.id === id);
              return process ? `${process.brandName} · ${process.processName}` : id;
            });
            return (
              <tr key={entry.employeeId}>
                <td><strong>{text(employee?.name) || entry.employeeId}</strong></td>
                <td>{text(master.pods.find((pod) => pod.id === employee?.podId)?.name)}</td>
                <td>{processNames.join(", ") || "Not assigned"}</td>
                <td>{entry.compOffEarned ? <span className="status-pill pending">Earned</span> : "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function PeoplePage({ master, roster }: { master: MasterData; roster: RosterState | null }) {
  const entries = roster?.entries ?? [];
  const employees = master.employees.filter((employee) => employee.active !== false);
  return (
    <>
      <div className="page-heading"><div><h1>People and workload</h1><p>Daily capacity is charged only for processes an employee actually covers.</p></div></div>
      <section className="panel">
        {employees.length === 0 ? (
          <div className="empty-state"><Users size={25} /><h2>No active employees</h2><p>Create employees in Master data before generating a roster.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Employee</th><th>Pod</th><th>Preferred off</th><th>Max consecutive</th><th>Capacity</th><th>Days working</th><th>Sunday offs</th></tr></thead>
              <tbody>
                {employees.map((employee) => {
                  const assignments = entries.filter((entry) => entry.employeeId === employee.id);
                  return (
                    <tr key={text(employee.id)}>
                      <td><strong>{text(employee.name)}</strong><div className="table-subtext">{text(employee.email)}</div></td>
                      <td>{text(master.pods.find((pod) => pod.id === employee.podId)?.name)}</td>
                      <td>{text(employee.preferredWeeklyOff)}</td>
                      <td>{text(employee.maxConsecutiveDays)} days</td>
                      <td>{text(employee.dailyCapacity)} units</td>
                      <td>{assignments.filter((entry) => entry.status === "work").length}</td>
                      <td>{assignments.filter((entry) => entry.status === "off" && new Date(`${entry.date}T00:00:00.000Z`).getUTCDay() === 0).length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function MasterPage({
  master,
  onSave,
  onDelete,
  busy,
}: {
  master: MasterData;
  onSave: (resource: MasterResource, values: Record<string, unknown>, id?: string) => Promise<void>;
  onDelete: (resource: MasterResource, id: string) => Promise<void>;
  busy: string | null;
}) {
  const [resource, setResource] = useState<MasterResource>("employees");
  const [editing, setEditing] = useState<MasterRow | null | undefined>(undefined);
  const rows = master[resource];
  const save = async (type: MasterResource, values: Record<string, unknown>, id?: string) => {
    await onSave(type, values, id);
    setEditing(undefined);
  };
  return (
    <>
      <div className="page-heading">
        <div><h1>Master data</h1><p>Changes are audited. Referenced records must be reassigned before deletion.</p></div>
        <button type="button" className="button primary" onClick={() => setEditing(null)}><Plus size={15} /> Add {MASTER_LABELS[resource].slice(0, -1)}</button>
      </div>
      <div className="toolbar">
        {MASTER_RESOURCES.map((item) => (
          <button type="button" key={item} className={`button small ${resource === item ? "selected" : ""}`} aria-pressed={resource === item} onClick={() => setResource(item)}>
            {MASTER_LABELS[item]} <span className="tab-count">{master[item].length}</span>
          </button>
        ))}
      </div>
      <section className="panel">
        {rows.length === 0 ? (
          <div className="empty-state"><Database size={25} /><h2>No {MASTER_LABELS[resource].toLowerCase()} yet</h2><p>Create the first record to make it available to scheduling.</p></div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th>Record</th><th>Details</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {rows.map((row, index) => {
                  const display = displayMasterRow(resource, row, master);
                  const id = idFor(resource, row);
                  return (
                    <tr key={id ?? index}>
                      <td><strong>{display.title}</strong></td>
                      <td>{display.detail || "—"}</td>
                      <td><span className={`status-pill ${display.status === "approved" || display.status === "Active" ? "ok" : display.status === "pending" ? "pending" : ""}`}>{display.status}</span></td>
                      <td>
                        <div className="inline-actions">
                          <button type="button" className="button small" onClick={() => setEditing(row)}>Edit</button>
                          <button type="button" className="button small danger" onClick={() => id && void onDelete(resource, id)} disabled={busy === "delete"}>Delete</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editing !== undefined && (
        <MasterEditor
          key={`${resource}-${editing ? idFor(resource, editing) : "new"}`}
          resource={resource}
          rows={master}
          existing={editing}
          onClose={() => setEditing(undefined)}
          onSave={save}
        />
      )}
    </>
  );
}

interface FieldDefinition {
  key: string;
  label: string;
  type: "text" | "email" | "number" | "date" | "time" | "select" | "checkbox";
  options?: { value: string; label: string }[];
  required?: boolean;
  full?: boolean;
  min?: number;
  max?: number;
}

function masterFields(resource: MasterResource, master: MasterData): FieldDefinition[] {
  const options = (values: MasterRow[], label: (row: MasterRow) => string) =>
    values.map((row) => ({ value: text(row.id), label: label(row) }));
  switch (resource) {
    case "pods":
      return [{ key: "name", label: "Pod name", type: "text", required: true }];
    case "employees":
      return [
        { key: "name", label: "Full name", type: "text", required: true },
        { key: "email", label: "Email", type: "email", required: true },
        { key: "podId", label: "Pod", type: "select", required: true, options: options(master.pods, (row) => text(row.name)) },
        { key: "preferredWeeklyOff", label: "Preferred weekly off", type: "select", required: true, options: WEEKDAY_OPTIONS.map(([value, label]) => ({ value, label })) },
        { key: "maxConsecutiveDays", label: "Maximum consecutive workdays", type: "number", min: 1, max: 14, required: true },
        { key: "dailyCapacity", label: "Daily workload capacity", type: "number", min: 1, max: 24, required: true },
        { key: "active", label: "Active employee", type: "checkbox" },
      ];
    case "brands":
      return [
        { key: "name", label: "Brand name", type: "text", required: true },
        { key: "active", label: "Active brand", type: "checkbox" },
      ];
    case "processes":
      return [{ key: "name", label: "Process name", type: "text", required: true }];
    case "brandProcesses":
      return [
        { key: "brandId", label: "Brand", type: "select", required: true, options: options(master.brands, (row) => text(row.name)) },
        { key: "processId", label: "Process", type: "select", required: true, options: options(master.processes, (row) => text(row.name)) },
        { key: "operatingCalendar", label: "Operating calendar", type: "select", required: true, options: [
          { value: "ALL_DAYS", label: "All days" },
          { value: "EXCEPT_HOLIDAYS", label: "Except holidays" },
          { value: "EXCEPT_SUNDAYS_AND_HOLIDAYS", label: "Except Sundays and holidays" },
        ] },
        { key: "minimumStaff", label: "Default minimum staff", type: "number", min: 1, max: 100, required: true },
        { key: "workloadUnits", label: "Workload units per employee", type: "number", min: 1, max: 24, required: true },
        { key: "shiftStart", label: "Shift starts", type: "time", required: true },
        { key: "shiftEnd", label: "Shift ends", type: "time", required: true },
        { key: "activeFrom", label: "Active from (optional)", type: "date" },
        { key: "activeTo", label: "Active until (optional)", type: "date" },
        ...WEEKDAY_OPTIONS.map(([day, label]) => ({ key: `override-${day}`, label: `${label} minimum override`, type: "number" as const, min: 0, max: 100 })),
      ];
    case "assignments":
      return [
        { key: "employeeId", label: "Employee", type: "select", required: true, options: options(master.employees, (row) => text(row.name)) },
        { key: "brandProcessId", label: "Brand process", type: "select", required: true, options: options(master.brandProcesses, (row) => `${text(master.brands.find((brand) => brand.id === row.brandId)?.name)} · ${text(master.processes.find((process) => process.id === row.processId)?.name)}`) },
        { key: "role", label: "Role", type: "select", required: true, options: [{ value: "primary", label: "Primary" }, { value: "backup", label: "Backup" }] },
      ];
    case "holidays":
      return [
        { key: "date", label: "Date", type: "date", required: true },
        { key: "name", label: "Holiday name", type: "text", required: true },
      ];
    case "leaves":
      return [
        { key: "employeeId", label: "Employee", type: "select", required: true, options: options(master.employees, (row) => text(row.name)) },
        { key: "startDate", label: "Start date", type: "date", required: true },
        { key: "endDate", label: "End date", type: "date", required: true },
        { key: "kind", label: "Leave type", type: "select", required: true, options: [{ value: "planned", label: "Planned" }, { value: "comp_off", label: "Comp-off" }] },
        { key: "status", label: "Approval status", type: "select", required: true, options: [{ value: "pending", label: "Pending" }, { value: "approved", label: "Approved" }] },
        { key: "reason", label: "Reason", type: "text", required: true, full: true },
      ];
    case "users":
      return [
        { key: "username", label: "Username", type: "text", required: true },
        { key: "displayName", label: "Display name", type: "text", required: true },
        { key: "role", label: "Role", type: "select", required: true, options: [{ value: "manager", label: "Manager" }, { value: "pod_lead", label: "Pod lead" }] },
        { key: "employeeId", label: "Linked employee (pod lead)", type: "select", options: [{ value: "", label: "No employee" }, ...options(master.employees, (row) => text(row.name))] },
        { key: "podId", label: "Pod (pod lead)", type: "select", options: [{ value: "", label: "No pod" }, ...options(master.pods, (row) => text(row.name))] },
        { key: "active", label: "Active login", type: "checkbox" },
      ];
  }
}

function minutesToTime(value: unknown): string {
  const minutes = Number(value);
  if (!Number.isFinite(minutes)) return "08:00";
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function timeToMinutes(value: unknown): number {
  const [hours, minutes] = text(value).split(":").map(Number);
  return hours * 60 + minutes;
}

function MasterEditor({ resource, rows, existing, onClose, onSave }: MasterEditorProps) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const initialValues = useMemo(() => {
    const values: Record<string, string | boolean> = {};
    for (const field of masterFields(resource, rows)) {
      if (!existing) {
        values[field.key] = field.type === "checkbox" ? true : "";
        continue;
      }
      if (field.key.startsWith("override-")) {
        const day = field.key.replace("override-", "");
        const weekdayIndex = WEEKDAY_OPTIONS.findIndex(([value]) => value === day);
        const override = rows.weekdayMinimums.find(
          (item) => item.brandProcessId === existing.id && item.weekday === weekdayIndex,
        );
        values[field.key] = text(override?.minimumStaff);
      } else if (resource === "brandProcesses" && field.type === "time") {
        values[field.key] = minutesToTime(fieldValue(existing, field.key));
      } else if (field.type === "checkbox") {
        values[field.key] = fieldValue(existing, field.key) === true;
      } else {
        values[field.key] = text(fieldValue(existing, field.key));
      }
    }
    return values;
  }, [existing, resource, rows]);
  const [values, setValues] = useState<Record<string, string | boolean>>(initialValues);
  const fields = masterFields(resource, rows);
  const assignedId = existing ? idFor(resource, existing) : undefined;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const payload: Record<string, unknown> = {};
      const overrides: Record<string, number> = {};
      for (const field of fields) {
        const value = values[field.key];
        if (field.key.startsWith("override-")) {
          if (text(value) !== "") overrides[field.key.replace("override-", "")] = Number(value);
        } else if (field.type === "number") {
          payload[field.key] = Number(value);
        } else if (field.type === "time") {
          payload[field.key] = timeToMinutes(value);
        } else if (field.type === "checkbox") {
          payload[field.key] = value === true;
        } else if ((field.key === "activeFrom" || field.key === "activeTo") && value === "") {
          payload[field.key] = null;
        } else if ((field.key === "employeeId" || field.key === "podId") && value === "") {
          payload[field.key] = null;
        } else {
          payload[field.key] = value;
        }
      }
      if (resource === "brandProcesses") payload["weekdayOverrides"] = overrides;
      await onSave(resource, payload, assignedId);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save record.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="master-form-title">
        <div className="modal-header">
          <div><h2 id="master-form-title">{existing ? "Edit" : "Create"} {MASTER_LABELS[resource].replace(/s$/, "")}</h2><p>Changes apply to future draft generation and are recorded in the audit log.</p></div>
          <button type="button" className="icon-button" aria-label="Close form" onClick={onClose}><X size={17} /></button>
        </div>
        <form onSubmit={(event) => void submit(event)}>
          <div className="modal-body">
            {error && <Notice kind="error">{error}</Notice>}
            <div className="form-grid">
              {fields.map((field) => (
                field.type === "checkbox" ? (
                  <label className="checkbox-field field full" key={field.key}>
                    <input type="checkbox" checked={values[field.key] === true} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.checked }))} />
                    {field.label}
                  </label>
                ) : (
                  <div className={`field ${field.full ? "full" : ""}`} key={field.key}>
                    <label htmlFor={`master-${field.key}`}>{field.label}</label>
                    {field.type === "select" ? (
                      <select id={`master-${field.key}`} className="control" value={text(values[field.key])} onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))} required={field.required}>
                        <option value="">Select…</option>
                        {(field.options ?? []).map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
                      </select>
                    ) : (
                      <input
                        id={`master-${field.key}`}
                        className="control"
                        type={field.type}
                        value={text(values[field.key])}
                        min={field.min}
                        max={field.max}
                        required={field.required}
                        onChange={(event) => setValues((current) => ({ ...current, [field.key]: event.target.value }))}
                      />
                    )}
                  </div>
                )
              ))}
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="button" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : existing ? "Save changes" : "Create record"}</button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default App;
