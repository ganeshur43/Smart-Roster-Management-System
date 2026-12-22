import type { Conflict } from "./types";

export class PublishBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PublishBlockedError";
  }
}

export function assertPublishAllowed(
  conflicts: Conflict[],
  overrideReason?: string,
): void {
  const hardConflicts = conflicts.filter((conflict) => conflict.severity === "hard");
  if (hardConflicts.some((conflict) => conflict.code === "approved_leave")) {
    throw new PublishBlockedError("Approved leave cannot be overridden.");
  }
  if (hardConflicts.length > 0 && !overrideReason?.trim()) {
    throw new PublishBlockedError(
      "A written manager override reason is required to publish hard conflicts.",
    );
  }
}
