# RosterHQ — Smart operations roster

Live demo: **[smart-roster.ganeshur43.workers.dev](https://smart-roster.ganeshur43.workers.dev)**

RosterHQ plans staffing for D2C brand operations: Customer Support, Abandoned Cart, Retention, and NDR. It separates a brand process's operating calendar from an employee's working schedule, generates deterministic draft rosters in a browser Web Worker, and independently checks the saved roster in the API before publishing.

## Demo access

- Manager username: `manager`
- Pod lead usernames: `lead-pod-01` through `lead-pod-04`

Credentials are private Wrangler secrets. This repository does not contain passwords. Do not share secret values in chat, issues, screenshots, or commits.

## Stack and architecture

- React 19, Vite, strict TypeScript, Tailwind CSS 4.
- Hono API on Cloudflare Workers; the Worker serves the Vite build.
- Cloudflare D1 (SQLite) and Drizzle schema/migrations.
- Pure TypeScript scheduling/validation engine in `src/engine`; Vitest tests.
- Browser Web Worker (`src/worker/roster.worker.ts`) runs generation, validation, and recommendations without blocking the interface.

D1 was selected because it is available on Cloudflare's free tier, colocated with the Worker, uses familiar SQLite, and avoids operating a separate database service. Supabase was not used because the assignment requires free-tier Workers/D1 hosting and a Worker-served frontend, rather than a hosted Postgres project.

## Local setup

Requirements: Node.js 20+ and npm.

```powershell
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

The Vite development server proxies `/api` to `http://127.0.0.1:8787`. To run the Worker locally, use a separate terminal:

```powershell
npm run dev:worker
```

Wrangler's local D1 emulator could not be verified in the Windows environment used for this submission (`spawn UNKNOWN`); the remote D1 database and migrations were verified through Wrangler. If this local runtime issue reproduces on your machine, use a Linux GitHub Codespace and do not weaken Windows security controls.

### Cloudflare deployment

The committed `wrangler.toml` contains the production D1 database ID. For a new Cloudflare account, create a database and replace that ID with the new one.

```powershell
npx wrangler login
npx wrangler d1 create smart-roster
# Replace database_id in wrangler.toml with the ID from the previous command.
npx wrangler secret put MANAGER_PASSWORD
npx wrangler secret put POD_LEAD_PASSWORD
npx wrangler secret put SESSION_SECRET
npm ci
npm run build
npx wrangler d1 migrations apply smart-roster --remote
npx wrangler d1 execute smart-roster --remote --file=./drizzle/seed.sql
npx wrangler deploy
```

Choose strong, private values at the Wrangler prompts. `SESSION_SECRET` should be at least 32 characters. To set a secret again, rerun its `wrangler secret put` command. Never place password/secret values in `.env`, source, shell history, screenshots, or chat. **Do not rerun the seed against an existing production database**: the sample seed is for initial provisioning and contains fixed demo IDs.

The remote database is managed separately from source. To verify row counts without modifying data:

```powershell
npx wrangler d1 execute smart-roster --remote --command "SELECT COUNT(*) AS employees FROM employees; SELECT COUNT(*) AS brands FROM brands;"
```

## Data model

- `pods` group employees; `users` link manager or pod-lead identities to employees/pods.
- `employees` hold pod, preferred weekly-off weekday, consecutive-work limit, daily workload capacity, and active state.
- `brands` and `processes` are catalogs. `brand_processes` joins them and owns its calendar, minimum staffing, workload, shift, and active dates.
- `weekday_minimums` stores per-weekday demand overrides. `assignments` identify eligible primaries and backups.
- `holidays`, `leaves`, and `comp_off_ledger` represent company dates, employee absence/approval, and earned/used comp-off.
- `rosters` hold month/version/status; `roster_entries` hold one employee/date status and lock; `roster_entry_processes` records actual coverage.
- `roster_versions` stores publish snapshots; `audit_log` stores actor/action/before/after; `notifications` stores in-app publish notifications.

Foreign keys, unique constraints, and indexes protect relationships and common date/pod/process queries. Schema source is `src/db/schema.ts`; generated migrations are under `drizzle/migrations`.

## Scheduling and validation

1. Demand is generated for each operating process/date using its calendar and weekday-specific minimum.
2. Approved leave and locked cells are respected. Holidays close only the process calendars that exclude holidays; holiday work earns one comp-off.
3. Weekly offs are allocated deterministically, using eligibility/coverage first, then preference and Sunday fairness.
4. Eligible primaries are preferred; eligible backups fill remaining slots only when workload, shift, leave, lock, and streak constraints allow.
5. Unfilled minimums remain visible as hard conflicts. The engine does not pretend an unstaffed process is covered.
6. An independent validator checks the generated roster. API saves and edits revalidate, and publishing recomputes validation from D1 rules and saved entries.

The same deterministic engine has no UI, API, or database imports. Manager-triggered generation runs in a browser Web Worker. Validation before publish runs again in the Worker API.

## Views and workflows

- Overview dashboard: coverage percentage, hard conflicts, overloaded employees, Sunday-off fairness, and brand coverage.
- Roster: company month, pod, brand coverage, process, employee, and date views; manual edits show immediate validation.
- Daily coverage lists actual distinct employees and their process assignments.
- People view summarizes availability rules and scheduled work.
- Master data supports create/edit/delete for pods, employees, brands, processes, brand-process rules, assignments, holidays, leaves, and users. Referenced entities cannot be deleted until dependencies are removed or reassigned.
- CSV export quotes fields and prefixes spreadsheet-formula-leading values.
- Backup recommendations explain capacity, assignment eligibility, fairness, and blocking hard rules. A manager can apply an eligible fix and see its before/after date diff.
- Publishing creates a roster version and audit record and queues in-app notifications to pod leads. The header notification menu polls for new alerts, links to the relevant month, and marks them read through an owner-scoped API.
- Manager-only roster history and audit panels show published snapshots, override reasons, actor/action records, and abbreviated before/after details.

## Authentication and authorization

The login API checks seeded username/role against Wrangler password secrets. The session is HMAC-signed and stored in an HttpOnly, SameSite=Strict cookie. Protected routes load the current user/role from D1. Manager-only operations include generation saves, master-data mutation, publishing, override, audit, and version history. Pod leads can edit cells only for employees in their assigned pod. Writes require the current roster version; stale writes receive HTTP 409.

The publish endpoint does not accept a browser-supplied conflict list. It loads current rules, leaves, and stored roster entries from D1, validates those values server-side, blocks every approved-leave conflict unconditionally, and requires a written reason for other hard conflicts. It checks the authenticated manager role and roster version before committing. Client-side checks are for feedback only, not the source of authorization or publish policy.

## Sample data

The seed creates 32 employees, four pods, 25 brands, 100 brand-process pairs, three operating calendar rules, assignments and backups, holidays, leaves, and a draft roster. The first 20 brands have a dedicated employee across their processes; the last five distribute process ownership across two or three employees. A mid-month active date and deliberate two-person demand gap are included. To regenerate `drizzle/seed.sql`, use `node scripts/seed.mjs | Set-Content -Path .\drizzle\seed.sql`; inspect the diff and apply only when provisioning a new database.

## Verification

```powershell
npm run typecheck
npm test
npm run build
npx wrangler deploy --dry-run
npx drizzle-kit check
```

Test coverage includes single-owner leave with/without backups, a three-person team with one absent, holiday calendars, over-capacity backups, locked entries, month boundaries, backup repair/diff, publish override policy, CSV escaping, and a 32-person generation runtime check.

### D1 batch statement shape

D1 allows at most five `SELECT` terms in a compound statement. The roster writer therefore uses bounded multi-row `VALUES` sources, not a `UNION ALL SELECT` per row. Entry chunks use 12 rows (87 bound parameters including the write guard); process-coverage chunks use 40 rows (83 bound parameters). Each insert is guarded by the exact draft version and unique write nonce, so a stale writer inserts no rows. Do not change these chunks without checking D1's 100-parameter and SQL-statement-size limits.

## Assessment questions

### 1. How are employees, brands, processes, pods, and relationships modelled?

Employees belong to pods; users optionally link to an employee/pod. Brands and processes are reusable catalogs. A brand-process row models one operation for one brand, with its operating calendar, staffing minimum, workload, shift, and active dates. Assignments connect employees to that operation as primary or backup. This makes resource eligibility explicit while allowing one employee to own several processes and a process to have multiple staff.

### 2. How is a roster generated and checked?

The pure, deterministic TypeScript engine constructs demand from brand-process calendars and minimums, applies leave/locked cells, assigns weekly offs, then schedules eligible primaries and backups. It respects shifts, capacity, and consecutive days; unresolved demand stays a hard conflict. The independent validator runs after generation and edits; the API reloads persisted state and validates again before publish.

### 3. How are single-resource and multi-employee brands handled differently?

A dedicated single-resource brand has one primary eligible for its processes. If minimum coverage is one, that owner fills the slot when available; the engine does not invent another eligible worker. A multi-employee operation counts distinct eligible employees against its minimum. Assignments and workload are evaluated for each actual coverage, so absent staff reduce the distinct count and backups are charged only for processes they cover.

### 4. What happens when the only owner of a brand is unavailable?

Approved leave is immutable. The engine leaves the cell as leave and the process demand as an open hard gap unless an eligible backup with free capacity, a non-overlapping shift, and no broken schedule rule can cover it. Recommendations explain eligibility and blockers. If none are eligible, management must add/assign a backup or change staffing/coverage rules; a manager override cannot override approved leave.

### 5. How are conflicts and understaffing handled?

Conflicts have severity, date, brand/process, optional employee, reason, and suggested fix. Unfilled demand is visible, not hidden. Managers can apply a ranked backup fix and inspect its before/after diff. Publish blocks hard conflicts unless a manager records a reason, except approved-leave conflicts, which always block.

### 6. What is automated, what stays with humans, and why?

Deterministic demand creation, schedule generation, eligibility checks, validation, conflict reporting, backup ranking, version checks, and audit/snapshot recording are automated. Managers approve leave/rule changes, choose whether an explained non-leave conflict is acceptable, and provide any publish override rationale. The engine never uses an opaque model or silently trades hard rules for preferences.

### 7. What changes if team and brand count double?

Keep the scheduling engine pure and profile its arrays/maps before optimizing. Add pagination and filtered/virtualized views, chunk D1 reads/writes, and keep indexes for month/date, pod, process, and approval queries. For larger planning horizons, generate only affected dates and cache immutable master data while versioning it; benchmark Worker CPU and request size before expanding the workload.

### 8. What would you improve with one more week?

First solve the sample capacity feasibility and reduce the observed hard conflict count without weakening rules. Then complete a live Priya leave-repair/publish cycle, verify role restrictions and D1 version notifications, profile full-month Worker CPU, and add individual identity-provider integration.

## Honest verification status

| Check | Status | Evidence |
|---|---|---|
| Redesigned January sample shape | PASS | Reset seed defines 32 employees, 25 brands, 51 brand-processes, 52 primary and 152 backup assignments, and four relief employees with no primary assignments. |
| Capacity pre-check | PASS | On each of the two eight-hour shifts, primary eligible daily workload capacity is greater than its January process demand; this is a coarse upper-bound check, not a proof of feasible coverage after days-off constraints. |
| Target: exactly two hard conflicts | FAIL | Two real-engine runs on January 2027 produced 610 `missing_coverage` hard conflicts in the final measured fixture, not two. The two-attempt limit was reached; no further schedule tuning was done. |
| Generation runtime | PASS | Measured real-engine fixture completes below five seconds. |
| Priya three-day leave repair simulation | PASS (local fixture) | Vitest simulates Priya's approved 3-day leave and applies eligible assigned backups; live D1 leave remains pending and was not changed. |
| Reset-and-seed SQL | PASS | `drizzle/reset-seed.sql` applies ordered deletes and bounded inserts (at most 90 bound values per generated insert); locally checked against the migration with SQLite foreign-key/integrity checks. |
| Remote reset/seed | PASS | One `drizzle/reset-seed.sql` execution; read-only D1 confirms 32 employees, 25 brands, 51 brand-processes, 204 assignments, 152 backups, Priya leave pending, and 4 locked demo cells. No second seed run. |
| Publish with missing override reason | NOT TESTED on reset data | Earlier live API returned 422 requiring a written reason; no successful publish is claimed for this reset fixture. |
| Approved-leave override | PASS (policy test) | Automated test confirms approved leave cannot be overridden; live request not repeated on the reset dataset. |
| Successful publish/history/notification | NOT TESTED | The sample failed coverage feasibility; publishing was not attempted/committed. |
| Version history/audit/notification UI | NOT TESTED | No publish event exists in the reset database. |
| Pod-lead live cross-pod restrictions | NOT TESTED | Authorization has unit coverage, but no final live direct API probe. |
| Mobile, refresh, console, concurrency | NOT TESTED | No final browser verification after the reset. |
| Worker 10 ms CPU limit | NOT TESTED | No Cloudflare invocation CPU metrics were collected. |
| Secret scan | PASS | No passwords or secret values are included in the repository. |

## Limitations and honest status

- The prior D1 persistence defect was fixed: roster writes used a compound `UNION ALL SELECT` beyond D1's five-term limit. The current writer uses guarded, bounded multi-row `VALUES` inserts.
- The redesigned sample still has 610 hard coverage gaps in the observed local engine run (608 beyond the two deliberately locked Brand 25 / Retention dates). This is a genuine fixture/coverage feasibility failure; no hard constraint or minimum was weakened and no successful publish is claimed.
- Local Wrangler D1 failed on Windows with `spawn UNKNOWN`; the remote D1 works through Wrangler. Oxlint's Windows native binding was blocked by Application Control. Security settings were not changed.
- CSV import and comparing roster plans are intentionally omitted. Version history/audit and notification UI remain implemented but unverified against a published roster in the reset database.
- Worker CPU under the free-tier 10 ms limit has not been measured from Cloudflare invocation metrics for the full-month save/publish path. The D1 row-write SQL limit failure is fixed and the full-month save persisted; verify CPU with Cloudflare request metrics before relying on a strict CPU budget.
- Demo users share role-level credentials held in Wrangler secrets. This is intentionally a hiring-demo authentication design, not a production identity provider. Use individual identities before real operational use.
