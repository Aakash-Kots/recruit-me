import { CaptureCapability, CaptureMetricName } from "@/lib/enums/capture";
import type { CaptureFeature } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Features */
// /////////////////////////////////////////////

/** The rule metrics read off a scope's agent sessions and sub-agents. */
export const SESSION_FEATURES: readonly CaptureFeature[] = [
  {
    name: CaptureMetricName.SessionCount,
    version: 1,
    requires: CaptureCapability.Prompts,
    compute: (rows) =>
      rows.sessions.filter(({ parentSessionId }) => parentSessionId === null)
        .length,
  },
  {
    name: CaptureMetricName.SubagentCount,
    version: 1,
    requires: CaptureCapability.Subagents,
    compute: (rows) =>
      rows.sessions.filter(({ parentSessionId }) => parentSessionId !== null)
        .length,
  },
  // A sub-agent with no recorded type still counts toward `subagent_count`, just
  // not toward any type's tally.
  {
    name: CaptureMetricName.SubagentTypeCounts,
    version: 1,
    requires: CaptureCapability.Subagents,
    compute: (rows) => {
      const typed = rows.sessions.flatMap(
        ({ parentSessionId, subagentType }) =>
          parentSessionId === null || subagentType === null
            ? []
            : [subagentType],
      );
      return Object.fromEntries(
        [...Map.groupBy(typed, (subagentType) => subagentType)].map(
          ([subagentType, sessions]) => [subagentType, sessions.length],
        ),
      );
    },
  },
];
