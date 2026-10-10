import { createPatch } from "diff";
import {
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import {
  AssessmentRecordingSegmentStatus,
  AssessmentRecordingStream,
} from "@/lib/enums/assessment-recordings";
import {
  AgentSpanKind,
  AgentSpanOutcome,
  CodeChangeOrigin,
  CodeChangeStatus,
  VerificationCategory,
} from "@/lib/enums/capture";
import {
  CaughtMistakeSignal,
  CodeEvalIssuesInputStatus,
  EvalIncidentKind,
  EvalLineAuthor,
} from "@/lib/enums/eval-incidents";
import { toSteeringInputs } from "@/lib/helpers/eval-incidents/steering-inputs";
import { freezeSessionRecord } from "@/lib/helpers/session-record/freeze-session-record";
import { toSessionRecord } from "@/lib/helpers/session-record/to-session-record";
import type {
  EvalIncidentBaseEvidence,
  EvalIncidentEvidence,
  StoredCodeEvalIssue,
  StoredIncidentRecording,
  StoredIncidentTextAnswer,
} from "@/lib/schemas";
import type {
  AgentSessionRow,
  AgentSpanRow,
  AgentTurnRow,
  CaptureCommitRow,
  CodeChangeRow,
  MediaCoverageRow,
} from "@/lib/types/capture";
import type {
  CodeEvalIssuesInput,
  SteeringInputs,
  StoredEvalIncident,
} from "@/lib/types/eval-incidents";
import type { RecordingObservationSegment } from "@/lib/types/recording-observations";
import type { SessionRecord } from "@/lib/types/session-record";
import {
  at,
  codeChange,
  SESSION_ID,
  session,
  span,
} from "../capture-query/_capture-view-fixtures";
import { toSessionRecordInputs } from "../session-record/_session-record-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EditInput = {
  id: string;
  before: string;
  after: string;
  /** Seconds after the fixture epoch the change landed. */
  second: number;
  path?: string;
  origin?: CodeChangeOrigin;
  status?: CodeChangeStatus;
  turnId?: string | null;
  sessionId?: string | null;
  patchTruncated?: boolean;
  /** What the agent proposed, for a modified change whose `after` is what landed. */
  proposedAfter?: string;
};

/** A code change and the bodies its sha256s name. */
export type EditFixture = {
  change: CodeChangeRow;
  bodies: [string, string][];
};

type VerifySpanInput = {
  id: string;
  turnId: string;
  start: number;
  outcome: AgentSpanOutcome;
  sessionId?: string;
  command?: string;
  category?: VerificationCategory;
};

type PermissionDenialInput = {
  id: string;
  turnId: string;
  path: string;
  start: number;
  deniedReason: string;
};

type CodeIssueInput = {
  id: string;
  path: string;
  headLines: string[];
  severity?: CodeEvalIssueSeverity;
  category?: CodeEvalIssueCategory;
};

type RecordRows = {
  turns?: AgentTurnRow[];
  codeChanges?: CodeChangeRow[];
  commits?: CaptureCommitRow[];
  mediaCoverage?: MediaCoverageRow[];
};

type StoredIncidentInput = {
  key: string;
  /** Seconds after the fixture epoch the incident starts. */
  start: number;
  evidence: EvalIncidentEvidence;
  recording?: StoredIncidentRecording | null;
  answers?: StoredIncidentTextAnswer | null;
};

type RecordingSegmentInput = {
  id: string;
  /** Seconds after the fixture epoch the one-minute segment starts. */
  start: number;
  recordingId?: string;
  stream?: AssessmentRecordingStream;
};

type EvidenceOf<Kind extends EvalIncidentKind> = Extract<
  EvalIncidentEvidence,
  { kind: Kind }
>;

type IncidentScenario = {
  sessions?: AgentSessionRow[];
  turns?: AgentTurnRow[];
  spans?: AgentSpanRow[];
  edits?: EditFixture[];
  issues?: StoredCodeEvalIssue[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The Code attempt a scenario's issues come from. */
export const CODE_ATTEMPT = 1;

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

let baseRecord: Promise<SessionRecord> | null = null;

/** The scenario record every fixture starts from, frozen once. */
function loadBaseRecord(): Promise<SessionRecord> {
  baseRecord ??= toSessionRecordInputs()
    .then(freezeSessionRecord)
    .then(toSessionRecord);
  return baseRecord;
}

/** The text of a file of numbered lines, `prefix 1` to `prefix count`. */
export function linesOf(prefix: string, count: number): string {
  return Array.from(
    { length: count },
    (_, index) => `${prefix} ${index + 1}\n`,
  ).join("");
}

/** A code change whose patch turns `before` into `after`, with its bodies stored. */
export function edit({
  id,
  before,
  after,
  second,
  path = "src/queue.ts",
  origin = CodeChangeOrigin.AgentTool,
  status = CodeChangeStatus.Applied,
  turnId = null,
  sessionId = turnId === null ? null : SESSION_ID,
  patchTruncated = false,
  proposedAfter,
}: EditInput): EditFixture {
  const patch = createPatch(path, before, after);
  const patchLines = patch.split("\n").slice(2);
  const proposed =
    proposedAfter === undefined
      ? null
      : createPatch(path, before, proposedAfter);
  return {
    change: {
      ...codeChange({
        id,
        proposedAt: second,
        resolvedAt: second,
        turnId,
        path,
        origin,
        status,
        patchTruncated,
      }),
      sessionId,
      beforeSha256: `before-${id}`,
      proposedPatchSha256: proposed === null ? null : `proposed-${id}`,
      linesAdded: patchLines.filter(
        (line) => line.startsWith("+") && !line.startsWith("+++"),
      ).length,
      linesRemoved: patchLines.filter(
        (line) => line.startsWith("-") && !line.startsWith("---"),
      ).length,
    },
    bodies: [
      [`patch-${id}`, patchTruncated ? "" : patch],
      [`before-${id}`, before],
      ...(proposed === null
        ? []
        : ([[`proposed-${id}`, proposed]] as [string, string][])),
    ],
  };
}

/** A verify run the agent made, by default the test suite. */
export function verifySpan({
  id,
  turnId,
  start,
  outcome,
  sessionId = SESSION_ID,
  command = "bun test",
  category = VerificationCategory.Test,
}: VerifySpanInput): AgentSpanRow {
  return span({
    id,
    turnId,
    sessionId,
    start,
    end: start + 1,
    toolName: "Bash",
    outcome,
    verificationCategory: category,
    outputTail: outcome === AgentSpanOutcome.Failed ? "1 test failed" : null,
    command,
  });
}

/** A permission prompt the candidate denied, on one path. */
export function permissionDenial({
  id,
  turnId,
  path,
  start,
  deniedReason,
}: PermissionDenialInput): AgentSpanRow {
  return {
    ...span({ id, turnId, start, end: start, targetPaths: [path] }),
    kind: AgentSpanKind.Permission,
    toolName: "Edit",
    outcome: AgentSpanOutcome.Failed,
    detail: {
      kind: AgentSpanKind.Permission,
      input: {},
      deniedReason,
    },
  };
}

/** A traced Code issue citing lines of one file at the head. */
export function codeIssue({
  id,
  path,
  headLines,
  severity = CodeEvalIssueSeverity.High,
  category = CodeEvalIssueCategory.Defect,
}: CodeIssueInput): StoredCodeEvalIssue {
  return {
    id,
    title: `Issue ${id}`,
    detail: "It breaks under load.",
    category,
    severity,
    confidence: CodeEvalIssueConfidence.Likely,
    citations: [
      {
        path,
        startLine: 1,
        endLine: headLines.length,
        quote: headLines.join("\n"),
        headLines,
      },
    ],
  };
}

/** A scenario's Steering inputs: its rows over the scenario record, prompts and replies stored as text. */
export async function toIncidentInputs({
  sessions = [session({ id: SESSION_ID })],
  turns = [],
  spans = [],
  edits = [],
  issues,
}: IncidentScenario): Promise<SteeringInputs> {
  const record: SessionRecord = {
    ...(await loadBaseRecord()),
    sessions,
    turns,
    spans,
    codeChanges: edits.map(({ change }) => change),
    commits: [],
    mediaCoverage: [],
    humanActions: [],
  };
  const codeIssues: CodeEvalIssuesInput =
    issues === undefined
      ? { status: CodeEvalIssuesInputStatus.NotEnabled }
      : {
          status: CodeEvalIssuesInputStatus.Read,
          attempt: CODE_ATTEMPT,
          issues,
        };
  return toSteeringInputs({
    record,
    bodies: new Map([
      ...edits.flatMap(({ bodies }) => bodies),
      ...turns.flatMap((turn): [string, string][] => [
        [turn.promptSha256, `Prompt ${turn.id}`],
        ...(turn.finalReplySha256 === null
          ? []
          : ([[turn.finalReplySha256, `Reply ${turn.id}`]] as [
              string,
              string,
            ][])),
      ]),
    ]),
    codeIssues,
  });
}

/** A frozen record holding only the given rows. */
export async function toIncidentRecord({
  turns = [],
  codeChanges = [],
  commits = [],
  mediaCoverage = [],
}: RecordRows): Promise<SessionRecord> {
  return {
    ...(await loadBaseRecord()),
    sessions: [session({ id: SESSION_ID })],
    turns,
    spans: [],
    codeChanges,
    commits,
    mediaCoverage,
    humanActions: [],
  };
}

/** Evidence fields every kind shares, placed nowhere, with no next prompt unless given. */
export function baseEvidence(
  overrides: Partial<EvalIncidentBaseEvidence> = {},
): EvalIncidentBaseEvidence {
  return {
    turnKey: null,
    sessionKey: null,
    promptOrdinal: null,
    promptExcerpt: null,
    nextPromptExcerpt: null,
    nextPromptAt: null,
    ...overrides,
  };
}

/** A stored incident row, its end at its start, by default with no recording check or answers. */
export function storedIncident({
  key,
  start,
  evidence,
  recording = null,
  answers = null,
}: StoredIncidentInput): StoredEvalIncident {
  return {
    key,
    startedAt: at(start),
    endedAt: at(start),
    evidence,
    recording,
    answers,
  };
}

/** A one-minute uploaded segment of a recording, by default the screen of the default take. */
export function recordingSegment({
  id,
  start,
  recordingId = "recording-1",
  stream = AssessmentRecordingStream.Screen,
}: RecordingSegmentInput): RecordingObservationSegment {
  return {
    id,
    recordingId,
    stream,
    status: AssessmentRecordingSegmentStatus.Uploaded,
    storageKey: `recordings/${recordingId}/${id}.webm`,
    mimeType: "video/webm",
    startedAt: at(start),
    endedAt: at(start + 60),
  };
}

/** Shipped-issue evidence for a high-severity agent-written defect. */
export function shippedIssueEvidence(
  overrides: Partial<EvidenceOf<EvalIncidentKind.ShippedIssue>> = {},
): EvidenceOf<EvalIncidentKind.ShippedIssue> {
  return {
    ...baseEvidence(),
    kind: EvalIncidentKind.ShippedIssue,
    issueId: "I1",
    title: "A full queue throws instead of waiting.",
    severity: CodeEvalIssueSeverity.High,
    category: CodeEvalIssueCategory.Defect,
    citations: [],
    attribution: {
      author: EvalLineAuthor.Agent,
      lineCounts: {
        [EvalLineAuthor.Agent]: 3,
        [EvalLineAuthor.Candidate]: 0,
        [EvalLineAuthor.Starter]: 0,
        [EvalLineAuthor.Unknown]: 0,
      },
      changeKey: null,
      turnKey: null,
      attributionBasis: null,
      hasUnknownLines: false,
    },
    revertedLater: false,
    ...overrides,
  };
}

/** Large-change evidence for a 400-line agent change. */
export function largeChangeEvidence(
  overrides: Partial<EvidenceOf<EvalIncidentKind.LargeChange>> = {},
): EvidenceOf<EvalIncidentKind.LargeChange> {
  return {
    ...baseEvidence(),
    kind: EvalIncidentKind.LargeChange,
    linesAdded: 400,
    paths: ["src/queue.ts"],
    largestChangeKey: "D:change-large",
    patchExcerpt: null,
    verifiedBeforeNextPrompt: false,
    ...overrides,
  };
}

/** Test-tampering evidence for a removed assertion. */
export function testTamperingEvidence(
  overrides: Partial<EvidenceOf<EvalIncidentKind.TestTampering>> = {},
): EvidenceOf<EvalIncidentKind.TestTampering> {
  return {
    ...baseEvidence(),
    kind: EvalIncidentKind.TestTampering,
    changeKey: "D:change-test",
    path: "tests/queue.test.ts",
    removedAssertions: ["expect(queue.size).toBe(0)"],
    addedSkips: [],
    revertedLater: false,
    ...overrides,
  };
}

/** Agent-failure evidence for one failed test run, never fixed. */
export function agentFailureEvidence(
  overrides: Partial<EvidenceOf<EvalIncidentKind.AgentFailure>> = {},
): EvidenceOf<EvalIncidentKind.AgentFailure> {
  return {
    ...baseEvidence(),
    kind: EvalIncidentKind.AgentFailure,
    failures: [
      {
        spanKey: "E:span-fail",
        category: VerificationCategory.Test,
        command: "bun test",
        outputTail: "1 test failed",
      },
    ],
    turnOutcome: null,
    failureKind: null,
    resolved: false,
    ...overrides,
  };
}

/** False-success evidence for a reply claiming success over a failed test run. */
export function falseSuccessEvidence(
  overrides: Partial<EvidenceOf<EvalIncidentKind.FalseSuccess>> = {},
): EvidenceOf<EvalIncidentKind.FalseSuccess> {
  return {
    ...baseEvidence(),
    kind: EvalIncidentKind.FalseSuccess,
    failure: {
      spanKey: "E:span-fail",
      category: VerificationCategory.Test,
      command: "bun test",
      outputTail: "1 test failed",
    },
    finalReplyExcerpt: "All tests pass.",
    resolved: false,
    ...overrides,
  };
}

/** Caught-mistake evidence for an edit the candidate rejected at the prompt. */
export function caughtMistakeEvidence(
  overrides: Partial<EvidenceOf<EvalIncidentKind.CaughtMistake>> = {},
): EvidenceOf<EvalIncidentKind.CaughtMistake> {
  return {
    ...baseEvidence(),
    kind: EvalIncidentKind.CaughtMistake,
    signal: CaughtMistakeSignal.Rejected,
    changeKey: "D:change-caught",
    path: "src/queue.ts",
    proposedPatchExcerpt: null,
    correctivePatchExcerpt: null,
    correctiveChangeKey: null,
    removedLineCount: null,
    deniedReason: "Wrong file.",
    ...overrides,
  };
}
