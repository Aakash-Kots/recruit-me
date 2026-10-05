import type { AssessmentEvalSettleReason } from "@/lib/enums/assessment-evals";
import type {
  CaptureAnnotationKind,
  CaptureAnnotationLabelOutcomeKind,
} from "@/lib/enums/capture";
import type { PromptIntentBatch } from "@/lib/schemas";
import type {
  CaptureBodyContents,
  PromptIntentLabel,
  RecordingObservationValue,
} from "@/lib/types/capture";
import type { NormalizedWindowObservation } from "@/lib/types/recording-observations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One prompt to label, by the body hashes its texts are stored under. */
export type PromptIntentItemRef = {
  turnId: string;
  promptSha256: string;
  /** The reply the prompt answers; null for a session's first prompt. */
  previousReplySha256: string | null;
};

/** One prompt to label, with the texts the model reads. */
export type PromptIntentItem = {
  turnId: string;
  promptText: string;
  /** The tail of the reply the prompt answers; null when there is none. */
  previousReply: string | null;
};

/** What resolves one prompt's texts from its loaded bodies. */
export type ToPromptIntentItemInput = {
  ref: PromptIntentItemRef;
  bodies: CaptureBodyContents;
};

/** One batch's prompts beside what the model said about them. */
export type VerifyPromptIntentLabelsInput = {
  items: readonly PromptIntentItem[];
  labels: PromptIntentBatch["labels"];
};

/** One prompt's label once checked: unclear, with no quote, unless its quote is in the prompt. */
export type VerifiedPromptIntentLabel = PromptIntentLabel & {
  turnId: string;
  quote: string | null;
};

/** One labelled batch and the model that served it. */
export type PromptIntentBatchResult = {
  labels: VerifiedPromptIntentLabel[];
  servingModel: string;
};

/** A labelling run's claim: the run, and whether it was already complete. */
export type CaptureAnnotationRunClaim = {
  runId: string;
  isCompleted: boolean;
};

/** What one labelling request came to: its run, or why there was nothing to label. */
export type CaptureAnnotationLabelOutcome =
  | { kind: CaptureAnnotationLabelOutcomeKind.Run; runId: string }
  | {
      kind: CaptureAnnotationLabelOutcomeKind.Unavailable;
      reason: AssessmentEvalSettleReason;
    };

/** What a finished labelling run writes, by kind. */
export type CaptureAnnotationRunAnswers =
  | {
      kind: CaptureAnnotationKind.PromptIntent;
      labels: VerifiedPromptIntentLabel[];
    }
  | {
      kind: CaptureAnnotationKind.RecordingObservation;
      windows: NormalizedWindowObservation[];
    };

/** One `recording_observation` row's own fields, before its run's shared ones. */
export type RecordingObservationRow = {
  itemKey: string;
  /** The `E:` turn a step works on; null for a window row or an unlinked item. */
  subjectKey: string | null;
  rangeStart: Date;
  rangeEnd: Date;
  value: RecordingObservationValue;
  quote: string | null;
};
