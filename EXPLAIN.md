# Explaining the roster engine

## In plain language

Think of the engine as a careful checklist:

1. For each day, ask each brand-process rule whether it is open and how many different people it needs.
2. Mark approved leave and locked cells first. Those are facts, not preferences.
3. Give each employee a weekly off, choosing days that are least damaging to coverage. Use the preferred day and Sunday fairness only to break ties.
4. For each open process, consider assigned primaries before assigned backups. Add a person only if that person is available, has enough daily capacity, does not overlap another shift, and stays within the consecutive-day limit.
5. Count distinct people, not assignment rows. If the requirement still is not met, keep the shortfall visible.
6. Check the finished roster again with a separate validator.

The algorithm is deterministic: the same inputs produce the same result. It contains no LLM scheduling decisions.

## Worked example: Priya's leave

Suppose Brand North's Customer Support runs every day, needs one employee, and Priya is its only primary. One assigned backup, Asha, has a compatible shift, two free workload units, and is not on leave. Priya's approved leave covers 12–14 January.

- Demand remains one Customer Support employee on each of those dates because the process is open every day.
- Priya's roster entries on those dates become leave and cannot be changed to work.
- The validator initially reports one hard coverage gap per date.
- The recommendation list checks Asha's assignment, leave, existing work, shift, capacity, lock, weekly off, consecutive-day limit, and fairness. It explains why Asha is eligible.
- A manager applies Asha for 12 January. The repair rechecks the input server-side, changes only that date, and returns a before/after diff. Other dates remain unchanged.
- Repeat for 13 and 14 January. Publish still runs the independent validator; any unrelated hard conflicts require a written manager reason. A conflict involving approved leave always blocks publishing.

If Asha is not assigned, is also on leave, exceeds capacity, or has an overlapping shift, the recommendation shows the blocker. Management must add/assign a qualified backup or revise the staffing plan; the engine does not fabricate coverage.

## Decisions to defend

- **Why separate calendars from employee schedules?** The customer operation can be open while a particular employee is off. Demand and availability are separate inputs.
- **Why distinct employees for a minimum?** One person cannot satisfy a minimum of two, even if they have two assignment rows.
- **Why charge backup capacity only on coverage?** Eligibility to back up is not the same as actually working. Capacity follows the scheduled work.
- **Why keep gaps visible?** An honest understaffing conflict is safer than hiding a hard-rule violation behind a preference or fallback.
- **Why revalidate at publish?** Browser validation is useful feedback but is client-controlled and may be stale. The Worker reads persisted entries/rules and makes the publish decision.
- **Why D1 rather than Supabase?** The requested free-tier architecture uses Workers and a Worker-served frontend. D1 is Cloudflare-native, colocated, SQLite-based, and avoids a separate Postgres service.
- **Why a Worker for generation?** It keeps the interface responsive and avoids using server CPU for the search. The remaining limitation is that Worker execution still must be profiled against the account's free-plan CPU limit.

## Likely interview questions

**Can you guarantee an optimal roster?** No. This is a deterministic constraint-first heuristic with independently checked hard rules, not an optimizer proof. If no valid candidate is found, the validator reports the gap rather than claiming success.

**What if the only owner is on leave?** Keep the approved leave immutable, show the uncovered demand, rank only assigned eligible backups, and tell the manager which eligibility/capacity/rule prevented a fix.

**Can a manager override approved leave?** No. The server recognizes a structured approved-leave conflict and rejects publish regardless of the override reason.

**How do concurrent edits behave?** Every draft write carries a roster version. The Worker atomically advances that version before guarded batch writes; stale writes get a conflict and cannot delete/replace the new version's entries.

**How does the engine scale?** It pre-indexes assignments and employee/process eligibility, schedules in a Worker, and persists in bounded D1 batches. Larger datasets still require profiling and likely filtered/virtualized views and affected-date regeneration.

**What would you improve next?** Broader real-D1 concurrent/publish integration tests, complete history/audit/notification UX, deeper month-boundary context persistence, identity-provider integration, and formal runtime measurements for the free Worker CPU budget.
