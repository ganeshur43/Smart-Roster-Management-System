# Approach and engineering decisions

## Priorities

Scheduling correctness and explainable conflicts take precedence over presentation. The implementation uses one pure TypeScript engine shared by tests and a browser Web Worker. The API independently validates the saved database state before publishing; the frontend is never trusted to submit a conflict-free verdict.

## Model boundaries

An operating calendar belongs to a brand-process pair; availability belongs to an employee. This distinction prevents a person’s weekly off from accidentally changing whether a brand operation is open. Assignments explicitly define primary/backup eligibility. Coverage counts distinct people, and each backup's workload is included only when their roster entry actually covers that process.

## Algorithm

The engine builds date/process demand, respects approved leave and locked entries, chooses weekly offs by constrained eligibility and coverage impact, then fills demand with primary-first eligible candidates and backups. Stable IDs and lexical/date ordering make tie-breaks deterministic. Capacity, shifts, and consecutive work are checked during assignment and then independently validated. A shortfall is retained as a hard gap; no silent hard-rule relaxation is performed.

## Change handling

Leave/rule updates are persisted as master changes and the draft is revalidated on reload. Recommendations include explicit rule-break reasons. Applying a backup sends a versioned request; the server recalculates the repair from D1 state, writes only the affected date, validates again, and returns a before/after diff. Locked cells remain preserved; approved leave is not overrideable.

## Persistence and concurrency

D1 is colocated with the Cloudflare Worker and has a straightforward free-tier path for the assignment. Drizzle describes the schema, migrations are checked into source, and D1 queries use indexes on common filters. Roster writes use chunked D1 batches and optimistic version checks. Guarded row writes include the exact new version and a unique update nonce, preventing a stale client from deleting or replacing a newer draft after a race.

## Security

The Worker signs a short-lived HMAC session cookie with a Wrangler secret, marks it HttpOnly and SameSite=Strict, reloads user role/pod from D1 on protected requests, validates all request shapes, and checks role scope on each mutation. Publish is manager-only, recomputes hard conflicts from current database state, needs a written reason for other hard conflicts, and cannot override approved leave. Secrets are not committed.

## Tradeoffs and limits

This is a hiring-assignment MVP, not a full workforce management product. Demo authentication uses role-level secrets rather than individual password hashes/identity federation. The scheduling engine is deliberately understandable and deterministic rather than globally optimal. Browser-based live end-to-end checks were partially blocked by the integrated environment's TLS error; untested cases are listed in README, not represented as passes.
