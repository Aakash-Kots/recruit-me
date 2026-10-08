import { createPatch } from "diff";
import {
  CodeEvalIssueCategory,
  CodeEvalIssueConfidence,
  CodeEvalIssueSeverity,
} from "@/lib/enums/assessment-evals";
import {
  AgentSpanKind,
  AgentSpanOutcome,
  CodeChangeOrigin,
  CodeChangeStatus,
  VerificationCategory,
} from "@/lib/enums/capture";
import { CodeEvalIssuesInputStatus } from "@/lib/enums/eval-incidents";
import { toSteeringInputs } from "@/lib/helpers/eval-incidents/steering-inputs";
import { freezeSessionRecord } from "@/lib/helpers/session-record/freeze-session-record";
import { toSessionRecord } from "@/lib/helpers/session-record/to-session-record";
import type { StoredCodeEvalIssue } from "@/lib/schemas";
import type {
  AgentSessionRow,
  AgentSpanRow,
  AgentTurnRow,
  CodeChangeRow,
} from "@/lib/types/capture";
import type {
  CodeEvalIssuesInput,
  SteeringInputs,
} from "@/lib/types/eval-incidents";
import type { SessionRecord } from "@/lib/types/session-record";
import {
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
  baseRecord ??= freezeSessionRecord(await toSessionRecordInputs()).then(
    toSessionRecord,
  );
  const record: SessionRecord = {
    ...(await baseRecord),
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
