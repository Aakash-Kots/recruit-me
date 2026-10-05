import type { PromptIntentBatch } from "@/lib/schemas";
import type {
  CaptureBodyContents,
  PromptIntentLabel,
} from "@/lib/types/capture";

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

/** A labelling run's claim: the run, and the items left to label when it is not yet complete. */
export type CaptureAnnotationRunClaim = {
  runId: string;
  isCompleted: boolean;
  /** The labelled turns, in record order; empty for a completed run. */
  turnIds: string[];
};
