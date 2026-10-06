import { describe, expect, test } from "vitest";
import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import { RecordingObservationItem } from "@/lib/enums/capture";
import {
  CaptureEvidenceResolutionKind,
  CaptureViewSourceKind,
  ResolvedEvidenceKind,
} from "@/lib/enums/capture-query";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { summarizeResolvedEvidence } from "@/lib/helpers/capture-query/summarize-resolved-evidence";
import { at, observationId } from "./_capture-view-fixtures";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FOUND = {
  foundIn: CaptureViewSourceKind.Record,
  startedAt: at(0),
  endedAt: at(60),
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeResolvedEvidence", () => {
  test("a capture row summarizes as its kind, time and line", () => {
    expect(
      summarizeResolvedEvidence({
        kind: ResolvedEvidenceKind.Capture,
        resolution: {
          kind: CaptureEvidenceResolutionKind.Turn,
          key: "E:t1",
          ...FOUND,
          line: 'prompt "add the limiter"',
        },
      }),
    ).toEqual({
      key: "E:t1",
      found: true,
      summary: `turn at ${at(0).toISOString()}: prompt "add the limiter"`,
    });
  });

  test("a code change names the turn that made it", () => {
    const { summary } = summarizeResolvedEvidence({
      kind: ResolvedEvidenceKind.Capture,
      resolution: {
        kind: CaptureEvidenceResolutionKind.CodeChange,
        key: "D:c1",
        ...FOUND,
        line: "change src/app.ts +3 -1 (agent_tool, applied)",
        turnKey: "E:t1",
      },
    });

    expect(summary).toMatch(/ · by E:t1$/);
  });

  test("an observation says where to watch until the footage is deleted", () => {
    const observationEvidence = {
      kind: CaptureEvidenceResolutionKind.Observation,
      key: `O:${observationId(1)}`,
      ...FOUND,
      item: RecordingObservationItem.Step,
      line: "screen step",
    } as const;

    expect(
      summarizeResolvedEvidence({
        kind: ResolvedEvidenceKind.Capture,
        resolution: { ...observationEvidence, watchAt: at(5) },
      }).summary,
    ).toMatch(new RegExp(` · watch at ${at(5).toISOString()}$`));
    expect(
      summarizeResolvedEvidence({
        kind: ResolvedEvidenceKind.Capture,
        resolution: { ...observationEvidence, watchAt: null },
      }).summary,
    ).not.toContain("watch at");
  });

  test("a sub-agent's session names its type and parent turn", () => {
    const { summary } = summarizeResolvedEvidence({
      kind: ResolvedEvidenceKind.Capture,
      resolution: {
        kind: CaptureEvidenceResolutionKind.Session,
        key: "S:sub",
        ...FOUND,
        provider: AgentProviderKind.ClaudeCode,
        subagentType: "Explore",
        parentTurnKey: "E:t1",
        turnCount: 2,
      },
    });

    expect(summary).toContain("sub-agent Explore");
    expect(summary).toContain("2 turns, launched by E:t1");
  });

  test("a missing capture key and an unresolved GitHub key are not found", () => {
    expect(
      summarizeResolvedEvidence({
        kind: ResolvedEvidenceKind.Capture,
        resolution: { kind: CaptureEvidenceResolutionKind.Missing, key: "E:x" },
      }),
    ).toEqual({ key: "E:x", found: false, summary: null });
    expect(
      summarizeResolvedEvidence({
        kind: ResolvedEvidenceKind.Github,
        resolution: { kind: EvalCitationKind.Unresolved, key: "P:1" },
      }),
    ).toEqual({ key: "P:1", found: false, summary: null });
  });
});
