import { AssessmentDisclosureVersion } from "@/lib/enums/assessments";
import {
  CaptureCapability,
  CaptureScopeKind,
  CaptureSource,
} from "@/lib/enums/capture";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveStreamCapabilitiesInput = {
  scopeKind: CaptureScopeKind;
  source: CaptureSource;
  disclosureVersion: AssessmentDisclosureVersion;
};

type CapabilitiesByVersion = Record<
  AssessmentDisclosureVersion,
  readonly CaptureCapability[]
>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const NONE: readonly CaptureCapability[] = [];

const AGENT_TURNS: readonly CaptureCapability[] = [
  CaptureCapability.Prompts,
  CaptureCapability.FinalReply,
  CaptureCapability.ToolCalls,
];

const FULL_HOOK_SET: readonly CaptureCapability[] = [
  ...AGENT_TURNS,
  CaptureCapability.Permissions,
  CaptureCapability.Subagents,
];

const EDIT_LEDGER: readonly CaptureCapability[] = [
  ...FULL_HOOK_SET,
  CaptureCapability.Edits,
];

const WORKING_TREE: readonly CaptureCapability[] = [
  CaptureCapability.WorkingTree,
];

const WORKING_TREE_WITH_SHELL_DIFFS: readonly CaptureCapability[] = [
  ...WORKING_TREE,
  CaptureCapability.ShellDiffs,
];

const TRANSCRIPT: readonly CaptureCapability[] = [
  CaptureCapability.TokenUsage,
  CaptureCapability.IntermediateText,
];

const EDITOR_EXTENSION: readonly CaptureCapability[] = [
  CaptureCapability.Saves,
  CaptureCapability.Terminal,
  CaptureCapability.Idle,
  CaptureCapability.DiffReview,
];

// Follows the hook registrations each disclosure promised: turns from V3, the
// full hook set from V5, the edit ledger from V6, working-tree snapshots from V7.
// V9 and V10 add the transcript, the extension and per-command shell diffs.
const CAPABILITIES: Record<CaptureSource, CapabilitiesByVersion> = {
  [CaptureSource.AgentHooks]: {
    [AssessmentDisclosureVersion.V1]: NONE,
    [AssessmentDisclosureVersion.V2]: NONE,
    [AssessmentDisclosureVersion.V3]: AGENT_TURNS,
    [AssessmentDisclosureVersion.V4]: AGENT_TURNS,
    [AssessmentDisclosureVersion.V5]: FULL_HOOK_SET,
    [AssessmentDisclosureVersion.V6]: EDIT_LEDGER,
    [AssessmentDisclosureVersion.V7]: EDIT_LEDGER,
    [AssessmentDisclosureVersion.V8]: EDIT_LEDGER,
    [AssessmentDisclosureVersion.V9]: EDIT_LEDGER,
    [AssessmentDisclosureVersion.V10]: EDIT_LEDGER,
  },
  [CaptureSource.WorkingTreeSnapshot]: {
    [AssessmentDisclosureVersion.V1]: NONE,
    [AssessmentDisclosureVersion.V2]: NONE,
    [AssessmentDisclosureVersion.V3]: NONE,
    [AssessmentDisclosureVersion.V4]: NONE,
    [AssessmentDisclosureVersion.V5]: NONE,
    [AssessmentDisclosureVersion.V6]: NONE,
    [AssessmentDisclosureVersion.V7]: WORKING_TREE,
    [AssessmentDisclosureVersion.V8]: WORKING_TREE,
    [AssessmentDisclosureVersion.V9]: WORKING_TREE_WITH_SHELL_DIFFS,
    [AssessmentDisclosureVersion.V10]: WORKING_TREE_WITH_SHELL_DIFFS,
  },
  [CaptureSource.AgentTranscript]: {
    [AssessmentDisclosureVersion.V1]: NONE,
    [AssessmentDisclosureVersion.V2]: NONE,
    [AssessmentDisclosureVersion.V3]: NONE,
    [AssessmentDisclosureVersion.V4]: NONE,
    [AssessmentDisclosureVersion.V5]: NONE,
    [AssessmentDisclosureVersion.V6]: NONE,
    [AssessmentDisclosureVersion.V7]: NONE,
    [AssessmentDisclosureVersion.V8]: NONE,
    [AssessmentDisclosureVersion.V9]: TRANSCRIPT,
    [AssessmentDisclosureVersion.V10]: TRANSCRIPT,
  },
  [CaptureSource.EditorExtension]: {
    [AssessmentDisclosureVersion.V1]: NONE,
    [AssessmentDisclosureVersion.V2]: NONE,
    [AssessmentDisclosureVersion.V3]: NONE,
    [AssessmentDisclosureVersion.V4]: NONE,
    [AssessmentDisclosureVersion.V5]: NONE,
    [AssessmentDisclosureVersion.V6]: NONE,
    [AssessmentDisclosureVersion.V7]: NONE,
    [AssessmentDisclosureVersion.V8]: NONE,
    [AssessmentDisclosureVersion.V9]: EDITOR_EXTENSION,
    [AssessmentDisclosureVersion.V10]: EDITOR_EXTENSION,
  },
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A follow-up's consent never covered agent capture, so it observes nothing; an
// empty set is what gates a stream, so nothing is written for it.
/** What a capture stream may observe under the candidate's accepted disclosure. */
export function resolveStreamCapabilities({
  scopeKind,
  source,
  disclosureVersion,
}: ResolveStreamCapabilitiesInput): readonly CaptureCapability[] {
  if (scopeKind === CaptureScopeKind.FollowUp) return NONE;
  return CAPABILITIES[source][disclosureVersion] ?? NONE;
}
