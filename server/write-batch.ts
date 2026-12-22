export interface WriteGuard {
  rosterId: string;
  version: number;
  nonce: string;
}

export interface GuardedInsert {
  sql: string;
  values: unknown[];
}

export function buildGuardedInsert(input: {
  table: "roster_entries" | "roster_entry_processes";
  columns: string[];
  rows: unknown[][];
  guard: WriteGuard;
}): GuardedInsert | null {
  if (input.rows.length === 0) return null;
  const rowValues = input.rows
    .map(() => `SELECT ${input.columns.map(() => "?").join(", ")} FROM guard`)
    .join(" UNION ALL ");
  return {
    sql: `WITH guard AS (
      SELECT 1 FROM rosters
      WHERE id = ? AND version = ? AND status = 'draft' AND updated_at = ?
    )
    INSERT INTO ${input.table} (${input.columns.join(", ")})
    ${rowValues}`,
    values: [
      input.guard.rosterId,
      input.guard.version,
      input.guard.nonce,
      ...input.rows.flat(),
    ],
  };
}
