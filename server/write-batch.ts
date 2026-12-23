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
    .map(() => `(${input.columns.map(() => "?").join(", ")})`)
    .join(", ");
  const selectedColumns = input.columns
    .map((_, index) => `column${index + 1}`)
    .join(", ");
  return {
    sql: `INSERT INTO ${input.table} (${input.columns.join(", ")})
      SELECT ${selectedColumns}
      FROM (VALUES ${rowValues})
      WHERE EXISTS (
        SELECT 1 FROM rosters
        WHERE id = ? AND version = ? AND status = 'draft' AND updated_at = ?
      )`,
    values: [
      ...input.rows.flat(),
      input.guard.rosterId,
      input.guard.version,
      input.guard.nonce,
    ],
  };
}
