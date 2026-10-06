import {
  COPILOT_ENTITY_ARG_KEY,
  COPILOT_TOOL_ENTITY_ARG,
} from "@/lib/constants/copilot";
import {
  CopilotEntityKind,
  CopilotMessageStatus,
  CopilotStepFailure,
} from "@/lib/enums/copilot";
import { toCopilotStepFailure } from "@/lib/helpers/copilot/to-copilot-step-failure";
import type { CopilotToolMessageView } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SummarizeCopilotStepsInput = {
  steps: CopilotToolMessageView[];
  /** The turn's wall time, or null while it streams or after it failed. */
  durationMs: number | null;
};

type EntityNoun = {
  singular: string;
  plural: string;
};

type EntityRead = {
  kind: CopilotEntityKind;
  id: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ENTITY_NOUNS: Record<CopilotEntityKind, EntityNoun> = {
  [CopilotEntityKind.Assessment]: {
    singular: "assessment",
    plural: "assessments",
  },
  [CopilotEntityKind.Candidate]: {
    singular: "candidate",
    plural: "candidates",
  },
  [CopilotEntityKind.Role]: { singular: "role", plural: "roles" },
  [CopilotEntityKind.RoleCandidate]: {
    singular: "role candidate",
    plural: "role candidates",
  },
  [CopilotEntityKind.RoleAssessment]: {
    singular: "role assessment",
    plural: "role assessments",
  },
};

const SECONDS_PER_MINUTE = 60;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Tool args are whatever the model sent, so the id is read defensively.
/** The entity a tool call read, or null when its tool takes none or the arg is absent. */
function toEntityRead(step: CopilotToolMessageView): EntityRead | null {
  const kind = COPILOT_TOOL_ENTITY_ARG[step.name];
  if (kind === null || typeof step.args !== "object" || step.args === null) {
    return null;
  }
  const argKey = COPILOT_ENTITY_ARG_KEY[kind];
  const id = Object.entries(step.args).find(([name]) => name === argKey)?.[1];
  return typeof id === "string" ? { kind, id } : null;
}

/** "a", "a and b", "a, b and c". */
function joinAsList(items: string[]): string {
  const last = items.at(-1);
  if (items.length < 2 || last === undefined) return last ?? "";
  return `${items.slice(0, -1).join(", ")} and ${last}`;
}

/** "4.2s" under a minute, "1m 5s" from there on. */
function formatStepsDuration(durationMs: number): string {
  // Rounded to tenths before the cut-off, so 59.96s reads "1m 0s", not "60.0s".
  const tenths = Math.round(durationMs / 100);
  if (tenths < SECONDS_PER_MINUTE * 10) return `${(tenths / 10).toFixed(1)}s`;
  const wholeSeconds = Math.round(durationMs / 1_000);
  return `${Math.floor(wholeSeconds / SECONDS_PER_MINUTE)}m ${wholeSeconds % SECONDS_PER_MINUTE}s`;
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// Records are counted once however many calls read them, so six calls over one
// assessment read "Looked at 1 assessment"; searches and lists name no record. Only
// calls that came back count, so a not-found id is never reported as looked at.
/** The one-line label a turn's collapsed tool calls show. */
export function summarizeCopilotSteps({
  steps,
  durationMs,
}: SummarizeCopilotStepsInput): string {
  const reads = steps.flatMap((step) => {
    const hasSucceeded =
      step.status === CopilotMessageStatus.Completed &&
      toCopilotStepFailure(step) === CopilotStepFailure.None;
    const read = hasSucceeded ? toEntityRead(step) : null;
    return read === null ? [] : [read];
  });
  const entityCounts = Object.values(CopilotEntityKind).flatMap((kind) => {
    const count = new Set(
      reads.filter((read) => read.kind === kind).map((read) => read.id),
    ).size;
    if (count === 0) return [];
    const noun = ENTITY_NOUNS[kind];
    return [`${count} ${count === 1 ? noun.singular : noun.plural}`];
  });
  const parts = [
    entityCounts.length > 0
      ? `Looked at ${joinAsList(entityCounts)}`
      : "Searched the workspace",
    durationMs === null ? null : formatStepsDuration(durationMs),
  ].filter((part): part is string => part !== null);

  return parts.join(" · ");
}
