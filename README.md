# RosterHQ — Smart operations roster

Live demo: [smart-roster.ganeshur43.workers.dev](https://smart-roster.ganeshur43.workers.dev)

RosterHQ plans staffing for D2C brand operations. Operating calendars belong to brand-processes; availability, capacity and weekly-off rules belong to employees. The deterministic TypeScript engine runs in a browser Web Worker and the Worker API independently validates persisted rosters before publishing.

## Demo

1. Sign in as manager and generate a January 2027 draft.
2. Approve Priya’s pending January 12–14 leave in Master Data.
3. Review the coverage gaps and ranked backup suggestions.
4. Apply an eligible backup and review the before/after diff.
5. Publish only after conflicts are resolved or a manager supplies a written override reason. Approved leave is never overrideable.

## Screenshots and notes

- [Roster month grid](docs/screenshots/1-roster.png)
- [Coverage gaps and backup suggestions](docs/screenshots/2-gap.png)
- [Version history and audit](docs/screenshots/3-history.png)
- [Approach](APPROACH.md)
- [Engine explanation and worked example](EXPLAIN.md)

## Stack and setup

- React + Vite + TypeScript + Tailwind CSS
- Hono on Cloudflare Workers, serving the frontend
- Cloudflare D1 (SQLite) with Drizzle schema/migrations
- Vitest; Wrangler deployment

Requirements: Node.js 20+ and npm.

```powershell
npm ci
npm run typecheck
npm test
npm run build
npm run dev
```

For local Worker development, run `npm run dev:worker` in another terminal. Local Wrangler D1 may require a Linux environment; the remote Worker and D1 are used for the deployed demo.

For Cloudflare setup, run `npx wrangler login`, create a D1 database if needed, set `MANAGER_PASSWORD`, `POD_LEAD_PASSWORD`, and `SESSION_SECRET` as Wrangler secrets, apply `drizzle/migrations` remotely, seed a new database with `drizzle/reset-seed.sql`, then build and deploy. The checked-in `wrangler.toml` points to the demo database. Do not execute the reset-and-seed file against a database whose data must be retained.

## Data model

Employees belong to pods; users link manager or pod-lead roles to employees/pods. Brands and processes are catalogs joined by `brand_processes`, which stores calendar, minimum staffing, workload, shift and active dates. Assignments define primary/backup eligibility. Leaves, holidays, comp-off ledger, roster entries, versions, audit events and notifications are separate records. See `src/db/schema.ts`.

D1 was chosen over Supabase because the requested deployment uses Cloudflare Workers and a Worker-served frontend. D1 is SQLite-based, colocated with the API, and available on Cloudflare’s free tier.

## Assumptions

- The company uses one timezone for roster dates.
- `ALL_DAYS` includes Sundays and holidays; `EXCEPT_HOLIDAYS` closes only on holidays; `EXCEPT_SUNDAYS_AND_HOLIDAYS` closes on both.
- Weekday overrides replace the default minimum for that weekday.
- Workload units are additive per employee/date. A backup consumes capacity only when scheduled to cover.
- A minimum requires distinct employees.
- Weekly off is evaluated Monday–Sunday; adjacent roster context is required for month-boundary rules.
- Approved leave cannot be overridden. Holiday work earns one comp-off.
- The seed includes four company holidays/process patterns, a pending Priya leave for the demo, and two locked, deliberate Brand 25 / Retention gaps on January 30–31.
- Workload is modeled in simple integer units and two eight-hour shifts. Production teams should calibrate these values using measured workload.

## Assessment answers

### 1. How are employees, brands, processes, pods, and relationships modelled?

Employees belong to pods. Brands and processes are reusable catalogs. A brand-process row defines one operation’s calendar, staffing minimum, workload, shift and active dates. Assignments connect employees to an operation as primary or backup.

### 2. How is a roster generated and checked?

The pure deterministic engine builds process/date demand, schedules around approved leave and locked cells, allocates weekly offs, then assigns eligible primaries and backups subject to shift, capacity and consecutive-day constraints. An independent validator checks the result; the API reloads current database state and validates again before publish.

### 3. How are single-resource and multi-employee brands handled differently?

A single-owner operation has one eligible primary and needs a capable backup whenever its calendar and off-days require relief. Multi-employee operations count distinct people against the minimum. Backup capacity is charged only on dates/processes actually covered.

### 4. What happens when the only owner of a brand is unavailable?

Approved leave remains immutable. The engine surfaces the staffing gap and ranks only assigned backups that satisfy leave, capacity, shift, weekly-off and streak rules. If no eligible backup exists, the gap remains visible and the assignment/capacity plan must change.

### 5. How are conflicts and understaffing handled?

Conflicts include severity, date, process, employee when applicable, reason and suggested fix. Gaps are not hidden. Managers can apply an eligible backup fix and inspect its diff. Publish requires a written override for other hard conflicts; an approved-leave conflict always blocks.

### 6. What is automated, what stays with humans, and why?

Demand generation, scheduling, validation, recommendations, version checks and audit recording are automated. Humans approve leave/rule changes and decide whether to accept a non-leave conflict with a written override. No LLM makes scheduling decisions.

### 7. What changes if team and brand count double?

Keep the engine pure, measure the bottlenecks, paginate/virtualize large views, retain indexed D1 queries, and continue chunking writes under D1 limits. Generate only affected dates after rule changes and benchmark Worker CPU before increasing scope.

### 8. What would you improve with one more week?

Improve scheduling optimisation using measured workload and fairer backup/off-day tradeoffs, then build a tool to compare alternative roster plans side by side. I would also add larger real-D1 concurrency and month-boundary integration tests.

## Known limitations

- The requested two-hard-conflict January target is not met by the current real-engine fixture: the local test measured **610** hard missing-coverage conflicts. The sample target needs further feasible workload/eligibility design; hard rules and minimums were not weakened.
- The full-month generation runtime is tested under five seconds locally; live Worker CPU against the 10 ms free-tier limit is not measured.
- Successful live publish, published history, and resulting notification receipt are not verified for the reset fixture.
- Local Wrangler D1 and Oxlint native execution can be restricted by Windows platform policy; no security settings were changed.
- Demo authentication uses role-level Wrangler secrets rather than an identity provider with individual employee credentials.
- CSV import and comparing alternative roster plans are not implemented.

## Verification

Current code checks: `npm run typecheck`, `npm test`, `npm run build`, and `npx drizzle-kit check`. Remote reset/seed, counts, and live authorization/publish outcomes should be checked independently for the target deployment before submission.
