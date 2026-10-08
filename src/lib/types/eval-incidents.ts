import type {
  CodeEvalIssuesInputStatus,
  EvalIncidentKind,
  EvalLineAuthor,
} from "@/lib/enums/eval-incidents";
import type {
  EvalIncidentBaseEvidence,
  EvalIncidentEvidence,
  EvalUpstreamAttempts,
  HeadLineAttribution,
  StoredCodeEvalIssue,
  StoredCodeIssueCitation,
} from "@/lib/schemas";
import type {
  AgentSpanRow,
  AgentTurnRow,
  CaptureBodyContents,
  CodeChangeRow,
  PatchHunkLines,
} from "@/lib/types/capture";
import type { TurnNesting } from "@/lib/types/capture-query";
import type { SessionRecord } from "@/lib/types/session-record";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What Steering read of the Code run on the same head. */
export type CodeEvalIssuesInput =
  | {
      status: CodeEvalIssuesInputStatus.Read;
      attempt: number;
      issues: StoredCodeEvalIssue[];
    }
  | {
      status:
        | CodeEvalIssuesInputStatus.Stale
        | CodeEvalIssuesInputStatus.Missing;
      attempt: number;
    }
  | { status: CodeEvalIssuesInputStatus.NotEnabled };

/** A landed code change in walk order, with its hunks or null when its patch is unknown. */
export type LandedCodeChange = {
  change: CodeChangeRow;
  hunks: PatchHunkLines[] | null;
};

/** Who owns one owned line: the agent, the candidate, or an unknown writer. */
export type HeadLineOwner =
  | EvalLineAuthor.Agent
  | EvalLineAuthor.Candidate
  | EvalLineAuthor.Unknown;

/** One surviving added line and the change that put it there. */
export type HeadLineEntry = {
  line: string;
  owner: HeadLineOwner;
  change: CodeChangeRow;
};

/** One path's surviving added lines, in the order they were added. */
export type HeadLinePool = {
  path: string;
  entries: HeadLineEntry[];
};

/** A path's text before the session's first landed change touched it; null when unknown or binary. */
export type HeadStarterFile = {
  path: string;
  content: string | null;
};

/** Some of one change's added lines that a later change removed. */
export type LineConsumption = {
  changeId: string;
  removedBy: CodeChangeRow;
  count: number;
  /** The removing hunk also added lines, so the lines were replaced, not reverted. */
  isRewrite: boolean;
};

/** Who last added each line still at the head, and what removed the rest. */
export type HeadLineWalk = {
  pools: HeadLinePool[];
  starterFiles: HeadStarterFile[];
  consumptions: LineConsumption[];
};

/** The walk's input: landed changes in order, and the bodies holding each path's text before the session. */
export type WalkHeadLinesInput = {
  landedChanges: readonly LandedCodeChange[];
  bodies: CaptureBodyContents;
};

/** A record's code changes and the bodies their patches were loaded into. */
export type ToLandedCodeChangesInput = {
  codeChanges: readonly CodeChangeRow[];
  bodies: CaptureBodyContents;
};

/** Which cited lines to attribute against a walk. */
export type AttributeHeadLinesInput = {
  walk: HeadLineWalk;
  citations: readonly StoredCodeIssueCitation[];
};

/** A Code issue's attribution, with the change that wrote most of its author's lines. */
export type IssueLineAttribution = {
  attribution: HeadLineAttribution;
  majorityChange: CodeChangeRow | null;
};

/** One of Code's issues with who put its cited lines at the head. */
export type AttributedCodeIssue = IssueLineAttribution & {
  issue: StoredCodeEvalIssue;
};

/** The frozen record, its loaded bodies and what Code said about the head. */
export type ToSteeringInputsInput = {
  record: SessionRecord;
  bodies: CaptureBodyContents;
  codeIssues: CodeEvalIssuesInput;
};

/** Everything a finder reads: the record and its bodies, the walk, and Code's issues attributed. */
export type SteeringInputs = ToSteeringInputsInput & {
  landedChanges: readonly LandedCodeChange[];
  walk: HeadLineWalk;
  nesting: TurnNesting;
  /** Every issue Code read on the head, attributed; empty unless Code's issues were read. */
  attributedIssues: AttributedCodeIssue[];
};

/** One incident a finder found, before the cap keys it. */
export type CandidateIncident = {
  kind: EvalIncidentKind;
  startedAt: Date;
  endedAt: Date;
  sessionId: string | null;
  codeChangeIds: string[];
  codeIssueId: string | null;
  /** The row the incident is anchored at, so ties in the cap's sort break the same way every time. */
  anchorId: string;
  evidence: EvalIncidentEvidence;
};

/** An incident the cap kept, keyed `X1…Xn` in time order. */
export type KeyedIncident = CandidateIncident & {
  key: string;
};

/** The incidents the cap kept, and how many of each kind it dropped. */
export type SelectedIncidents = {
  incidents: KeyedIncident[];
  droppedByKind: Record<EvalIncidentKind, number>;
};

/** A row's turn, or its session when it has no turn, to resolve to a top-level turn. */
export type RootTurnLookup = {
  turnId: string | null;
  sessionId: string | null;
  nesting: TurnNesting;
};

/** A top-level turn's verify spans, sub-agents' included. */
export type ListTurnVerifySpansInput = {
  turnId: string;
  spans: readonly AgentSpanRow[];
  nesting: TurnNesting;
};

/** The turn an incident sits in, and when its window ends. */
export type IncidentTurnContextInput = {
  inputs: SteeringInputs;
  turnId: string | null;
  /** When the incident's moment happened; the window runs from here to the next prompt. */
  at: Date;
};

/** The shared part of an incident's evidence, and the end of its window. */
export type IncidentTurnContext = {
  base: EvalIncidentBaseEvidence;
  sessionId: string | null;
  endedAt: Date;
  nextPrompt: AgentTurnRow | null;
};

/** A text body to excerpt, and how many characters of it to keep. */
export type BodyExcerptInput = {
  bodies: CaptureBodyContents;
  sha256: string | null;
  maxChars: number;
};

/** A patch body to excerpt, capped to the incident line budget; null when unreadable. */
export type PatchExcerptInput = {
  bodies: CaptureBodyContents;
  sha256: string | null;
};

/** A failed verify span, and the inputs to look for its later pass in. */
export type VerifyFailureResolvedInput = {
  inputs: SteeringInputs;
  failure: AgentSpanRow;
};

/** What `pin-inputs` writes onto a running run. */
export type PinEvalRunInputsInput = {
  runId: string;
  attempt: number;
  sessionRecordId: string;
  upstreamAttempts: EvalUpstreamAttempts;
};

/** The run to build incidents for, its pinned record, and the Code attempt it pinned; null when Code isn't enabled. */
export type BuildEvalIncidentsInput = {
  runId: string;
  attempt: number;
  sessionRecordId: string;
  assessmentId: string;
  headSha: string;
  codeAttempt: number | null;
};

/** What `build-incidents` hands the steps after it: counts only, never rows. */
export type BuiltEvalIncidents = {
  incidentCount: number;
  droppedByKind: Record<EvalIncidentKind, number>;
  untracedIssueCount: number;
  issueAuthors: Record<string, EvalLineAuthor>;
  codeIssuesStatus: CodeEvalIssuesInputStatus;
};
