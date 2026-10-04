import {
  AgentSpanKind,
  AgentSpanOutcome,
  CaptureCapability,
  CaptureMetricName,
} from "@/lib/enums/capture";
import type {
  AgentSpanRow,
  CaptureFeature,
  CaptureRowSet,
} from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// A scope's spans split by whether a top-level session or a sub-agent ran them.
type SpansBySessionLevel = {
  topLevel: AgentSpanRow[];
  subagent: AgentSpanRow[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A sub-agent's calls are its own delegated work, so they feed only the sub-agent
// tally and never the candidate's session counts.
function splitSpansBySessionLevel(rows: CaptureRowSet): SpansBySessionLevel {
  const subagentSessionIds = new Set(
    rows.sessions.flatMap(({ id, parentSessionId }) =>
      parentSessionId === null ? [] : [id],
    ),
  );
  return {
    topLevel: rows.spans.filter(
      ({ sessionId }) => !subagentSessionIds.has(sessionId),
    ),
    subagent: rows.spans.filter(({ sessionId }) =>
      subagentSessionIds.has(sessionId),
    ),
  };
}

// /////////////////////////////////////////////
/* Features */
// /////////////////////////////////////////////

// A tool call counts once its result lands: an edit refused at its permission
// prompt opened a span but never ran.
/** The rule metrics read off a scope's agent spans. */
export const SPAN_FEATURES: readonly CaptureFeature[] = [
  {
    name: CaptureMetricName.ToolUseCount,
    version: 1,
    requires: CaptureCapability.ToolCalls,
    compute: (rows) =>
      splitSpansBySessionLevel(rows).topLevel.filter(
        ({ kind, outcome }) =>
          kind === AgentSpanKind.ToolCall && outcome !== AgentSpanOutcome.Open,
      ).length,
  },
  {
    name: CaptureMetricName.PermissionPromptCount,
    version: 1,
    requires: CaptureCapability.Permissions,
    compute: (rows) =>
      splitSpansBySessionLevel(rows).topLevel.filter(
        ({ kind }) => kind === AgentSpanKind.Permission,
      ).length,
  },
  {
    name: CaptureMetricName.CompactionCount,
    version: 1,
    requires: CaptureCapability.Permissions,
    compute: (rows) =>
      splitSpansBySessionLevel(rows).topLevel.filter(
        ({ kind, endedAt }) =>
          kind === AgentSpanKind.Compaction && endedAt !== null,
      ).length,
  },
  {
    name: CaptureMetricName.SubagentToolCallCount,
    version: 1,
    requires: CaptureCapability.Subagents,
    compute: (rows) =>
      splitSpansBySessionLevel(rows).subagent.filter(
        ({ kind, outcome }) =>
          kind === AgentSpanKind.ToolCall && outcome !== AgentSpanOutcome.Open,
      ).length,
  },
];
