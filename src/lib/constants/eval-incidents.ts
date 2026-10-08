import {
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import { EvalIncidentKind } from "@/lib/enums/eval-incidents";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The most incidents one Steering run keeps; the rest are counted as dropped. */
export const EVAL_INCIDENT_MAX = 24;

// Within a tier every incident is kept before the next tier's first; large
// changes are then kept largest first.
/** The cap's keep order, highest tier first. */
export const EVAL_INCIDENT_PRIORITY: readonly ReadonlySet<EvalIncidentKind>[] =
  [
    new Set([
      EvalIncidentKind.ShippedIssue,
      EvalIncidentKind.FalseSuccess,
      EvalIncidentKind.TestTampering,
    ]),
    new Set([EvalIncidentKind.CaughtMistake]),
    new Set([EvalIncidentKind.AgentFailure]),
    new Set([EvalIncidentKind.LargeChange]),
  ];

/** The share of an issue's non-starter lines one owner must hold to be its author. */
export const EVAL_INCIDENT_ATTRIBUTION_MAJORITY = 0.6;

/** Added lines in one agent turn that make it a large change. */
export const EVAL_INCIDENT_LARGE_CHANGE_LINES = 150;

/** Distinct paths in one agent turn that make it a large change. */
export const EVAL_INCIDENT_LARGE_CHANGE_FILES = 6;

/** Lines of one agent change that must be removed for the removal to be a catch. */
export const EVAL_INCIDENT_CAUGHT_MIN_LINES = 3;

/** How soon after an agent change its removal still counts as a catch. */
export const EVAL_INCIDENT_CAUGHT_WINDOW_MS = 20 * 60_000;

/** Code issue severities that can become a shipped issue. */
export const EVAL_INCIDENT_TRACED_ISSUE_SEVERITIES: ReadonlySet<CodeEvalIssueSeverity> =
  new Set([CodeEvalIssueSeverity.High, CodeEvalIssueSeverity.Medium]);

// Maintainability issues never become incidents: they say nothing about a
// moment the candidate could have caught.
/** Code issue categories that can become a shipped issue. */
export const EVAL_INCIDENT_TRACED_ISSUE_CATEGORIES: ReadonlySet<CodeEvalIssueCategory> =
  new Set([
    CodeEvalIssueCategory.Defect,
    CodeEvalIssueCategory.Security,
    CodeEvalIssueCategory.TestGap,
  ]);

/** Code issue confidences that can become a shipped issue. */
export const EVAL_INCIDENT_TRACED_ISSUE_CONFIDENCES: ReadonlySet<CodeEvalIssueConfidence> =
  new Set([CodeEvalIssueConfidence.Likely]);

/** Characters of a prompt or the next prompt kept in an incident's evidence. */
export const EVAL_INCIDENT_PROMPT_EXCERPT_CHARS = 1_200;

/** Lines of a patch kept in an incident's evidence. */
export const EVAL_INCIDENT_PATCH_EXCERPT_LINES = 80;

/** Characters of an agent's final reply kept in an incident's evidence. */
export const EVAL_INCIDENT_REPLY_EXCERPT_CHARS = 1_200;

/** Characters of one patch line kept in an incident's evidence. */
export const EVAL_INCIDENT_PATCH_LINE_MAX_CHARS = 240;

/** Characters of a verify command kept in an incident's evidence. */
export const EVAL_INCIDENT_COMMAND_MAX_CHARS = 500;
