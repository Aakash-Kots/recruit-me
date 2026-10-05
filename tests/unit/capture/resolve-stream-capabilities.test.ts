import { describe, expect, test } from "vitest";
import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureCapability,
  CaptureScopeKind,
  CaptureSource,
} from "@/lib/enums/capture";
import { resolveStreamCapabilities } from "@/lib/helpers/capture/resolve-stream-capabilities";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const AGENT_TURNS = [
  CaptureCapability.Prompts,
  CaptureCapability.FinalReply,
  CaptureCapability.ToolCalls,
];

const FULL_HOOK_SET = [
  ...AGENT_TURNS,
  CaptureCapability.Permissions,
  CaptureCapability.Subagents,
];

const EDIT_LEDGER = [...FULL_HOOK_SET, CaptureCapability.Edits];

const HOOK_CAPABILITIES: [AssessmentDisclosureVersion, CaptureCapability[]][] =
  [
    [AssessmentDisclosureVersion.V1, []],
    [AssessmentDisclosureVersion.V2, []],
    [AssessmentDisclosureVersion.V3, AGENT_TURNS],
    [AssessmentDisclosureVersion.V4, AGENT_TURNS],
    [AssessmentDisclosureVersion.V5, FULL_HOOK_SET],
    [AssessmentDisclosureVersion.V6, EDIT_LEDGER],
    [AssessmentDisclosureVersion.V7, EDIT_LEDGER],
    [AssessmentDisclosureVersion.V8, EDIT_LEDGER],
    [AssessmentDisclosureVersion.V9, EDIT_LEDGER],
    [AssessmentDisclosureVersion.V10, EDIT_LEDGER],
  ];

const WORKING_TREE_WITH_SHELL_DIFFS = [
  CaptureCapability.WorkingTree,
  CaptureCapability.ShellDiffs,
];

const SNAPSHOT_CAPABILITIES: [
  AssessmentDisclosureVersion,
  CaptureCapability[],
][] = [
  [AssessmentDisclosureVersion.V1, []],
  [AssessmentDisclosureVersion.V2, []],
  [AssessmentDisclosureVersion.V3, []],
  [AssessmentDisclosureVersion.V4, []],
  [AssessmentDisclosureVersion.V5, []],
  [AssessmentDisclosureVersion.V6, []],
  [AssessmentDisclosureVersion.V7, [CaptureCapability.WorkingTree]],
  [AssessmentDisclosureVersion.V8, [CaptureCapability.WorkingTree]],
  [AssessmentDisclosureVersion.V9, WORKING_TREE_WITH_SHELL_DIFFS],
  [AssessmentDisclosureVersion.V10, WORKING_TREE_WITH_SHELL_DIFFS],
];

const TRANSCRIPT = [
  CaptureCapability.TokenUsage,
  CaptureCapability.IntermediateText,
];

const EDITOR_EXTENSION = [
  CaptureCapability.Saves,
  CaptureCapability.Terminal,
  CaptureCapability.Idle,
  CaptureCapability.DiffReview,
];

// The transcript and the extension are disclosed together, from V9 on.
const TRANSCRIPT_AND_EXTENSION_CAPABILITIES: [
  AssessmentDisclosureVersion,
  CaptureSource,
  CaptureCapability[],
][] = [
  [AssessmentDisclosureVersion.V8, CaptureSource.AgentTranscript, []],
  [AssessmentDisclosureVersion.V9, CaptureSource.AgentTranscript, TRANSCRIPT],
  [AssessmentDisclosureVersion.V10, CaptureSource.AgentTranscript, TRANSCRIPT],
  [AssessmentDisclosureVersion.V8, CaptureSource.EditorExtension, []],
  [
    AssessmentDisclosureVersion.V9,
    CaptureSource.EditorExtension,
    EDITOR_EXTENSION,
  ],
  [
    AssessmentDisclosureVersion.V10,
    CaptureSource.EditorExtension,
    EDITOR_EXTENSION,
  ],
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveStreamCapabilities", () => {
  test.each(HOOK_CAPABILITIES)(
    "an assessment's agent hooks under V%i observe the disclosed set",
    (disclosureVersion, expected) => {
      expect(
        resolveStreamCapabilities({
          scopeKind: CaptureScopeKind.Assessment,
          source: CaptureSource.AgentHooks,
          disclosureVersion,
        }),
      ).toEqual(expected);
    },
  );

  test.each(SNAPSHOT_CAPABILITIES)(
    "an assessment's working-tree snapshots under V%i observe the disclosed set",
    (disclosureVersion, expected) => {
      expect(
        resolveStreamCapabilities({
          scopeKind: CaptureScopeKind.Assessment,
          source: CaptureSource.WorkingTreeSnapshot,
          disclosureVersion,
        }),
      ).toEqual(expected);
    },
  );

  test.each(TRANSCRIPT_AND_EXTENSION_CAPABILITIES)(
    "an assessment under V%i observes the disclosed set from %s",
    (disclosureVersion, source, expected) => {
      expect(
        resolveStreamCapabilities({
          scopeKind: CaptureScopeKind.Assessment,
          source,
          disclosureVersion,
        }),
      ).toEqual(expected);
    },
  );

  test("a follow-up observes nothing from either source", () => {
    for (const source of Object.values(CaptureSource)) {
      expect(
        resolveStreamCapabilities({
          scopeKind: CaptureScopeKind.FollowUp,
          source,
          disclosureVersion: AssessmentDisclosureVersion.V8,
        }),
      ).toEqual([]);
    }
  });
});
