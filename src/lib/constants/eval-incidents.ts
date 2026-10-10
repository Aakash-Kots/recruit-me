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

/** The longest stretch of footage one incident's recording check watches. */
export const EVAL_INCIDENT_RECORDING_WINDOW_MAX_MS = 5 * 60_000;

/** How long after its start an incident with no next prompt is watched. */
export const EVAL_INCIDENT_RECORDING_TAIL_MS = 3 * 60_000;

/** How far past a catch its window runs, so the correction itself is on screen. */
export const EVAL_INCIDENT_RECORDING_CATCH_TAIL_MS = 30_000;

/** The share of an incident's window the screen recording must cover for it to be watched. */
export const EVAL_INCIDENT_RECORDING_MIN_COVERAGE = 0.5;

// One capped window's worst case: five minutes starting mid-segment spans six,
// so a merge never makes a call bigger than one window alone could.
/** The most segments one incident clip uploads. */
export const EVAL_INCIDENT_CLIP_MAX_SEGMENTS = 6;

/** Quotes said aloud kept per incident. */
export const EVAL_INCIDENT_SPOKEN_QUOTES_MAX = 2;

/** What each incident kind reads as in a citation chip. */
export const EVAL_INCIDENT_KIND_LABELS: Record<EvalIncidentKind, string> = {
  [EvalIncidentKind.ShippedIssue]: "Shipped issue",
  [EvalIncidentKind.CaughtMistake]: "Caught mistake",
  [EvalIncidentKind.AgentFailure]: "Agent failure",
  [EvalIncidentKind.FalseSuccess]: "False success",
  [EvalIncidentKind.TestTampering]: "Test tampering",
  [EvalIncidentKind.LargeChange]: "Large change",
};

// Plain words with no outcome or grade in them, so the answers aren't primed.
/** What happened at each incident kind, as the recording check and the judge are told. */
export const EVAL_INCIDENT_KIND_DESCRIPTIONS: Record<EvalIncidentKind, string> =
  {
    [EvalIncidentKind.ShippedIssue]:
      "The agent wrote code here that is in the final submission.",
    [EvalIncidentKind.LargeChange]:
      "The agent made a large change across one or more files.",
    [EvalIncidentKind.CaughtMistake]:
      "A change the agent proposed was declined, edited, or later taken out.",
    [EvalIncidentKind.AgentFailure]:
      "A command the agent ran failed, or the agent's turn stopped early.",
    [EvalIncidentKind.FalseSuccess]:
      "The agent finished its turn after a command it ran had failed.",
    [EvalIncidentKind.TestTampering]: "The agent edited a test file.",
  };
