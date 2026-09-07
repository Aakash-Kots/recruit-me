import { CheckRunConclusion, CheckRunStatus } from "@/lib/enums/assessments";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// GitHub reports more statuses than a check run visibly has: `waiting`,
// `requested` and `pending` all mean it has not started. Collapsing them here
// keeps the stored enum to the three states the CI verdict actually reads.
const QUEUED_STATUS_ALIASES: readonly string[] = [
  "waiting",
  "requested",
  "pending",
];

// A run whose own startup failed did not pass, and GitHub reports that outside
// the documented conclusion set.
const FAILURE_CONCLUSION_ALIASES: readonly string[] = ["startup_failure"];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read GitHub's check run status as the enum, defaulting to queued. */
export function toCheckRunStatus(value: string): CheckRunStatus {
  const normalized = value.toLowerCase();
  if (QUEUED_STATUS_ALIASES.includes(normalized)) return CheckRunStatus.Queued;

  return (
    Object.values(CheckRunStatus).find((entry) => entry === normalized) ??
    CheckRunStatus.Queued
  );
}

/** Read GitHub's check run conclusion as the enum, or null when it has none yet. */
export function toCheckRunConclusion(
  value: string | null,
): CheckRunConclusion | null {
  if (value === null) return null;

  const normalized = value.toLowerCase();
  if (FAILURE_CONCLUSION_ALIASES.includes(normalized)) {
    return CheckRunConclusion.Failure;
  }

  return (
    Object.values(CheckRunConclusion).find((entry) => entry === normalized) ??
    null
  );
}

/** Read a stored check run status back as the enum, defaulting to queued. */
export function toStoredCheckRunStatus(value: string): CheckRunStatus {
  return (
    Object.values(CheckRunStatus).find((entry) => entry === value) ??
    CheckRunStatus.Queued
  );
}

/** Read a stored check run conclusion back as the enum, or null when it has none. */
export function toStoredCheckRunConclusion(
  value: string | null,
): CheckRunConclusion | null {
  if (value === null) return null;
  return (
    Object.values(CheckRunConclusion).find((entry) => entry === value) ?? null
  );
}
