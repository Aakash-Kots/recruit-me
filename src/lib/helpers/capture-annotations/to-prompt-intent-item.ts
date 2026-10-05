import { CAPTURE_ANNOTATION_REPLY_CONTEXT_CHARS } from "@/lib/constants/capture";
import { CaptureBodyMissingError } from "@/lib/errors/capture";
import type {
  PromptIntentItem,
  ToPromptIntentItemInput,
} from "@/lib/types/capture-annotations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The tail, since a reply ends on whatever it asked the candidate.
/** Resolve one prompt's texts, keeping only the end of the reply it answers. */
export function toPromptIntentItem({
  ref,
  bodies,
}: ToPromptIntentItemInput): PromptIntentItem {
  const promptText = bodies.get(ref.promptSha256);
  const previousReply =
    ref.previousReplySha256 === null
      ? null
      : bodies.get(ref.previousReplySha256);
  if (promptText === undefined || previousReply === undefined) {
    throw new CaptureBodyMissingError();
  }
  return {
    turnId: ref.turnId,
    promptText,
    previousReply:
      previousReply?.slice(-CAPTURE_ANNOTATION_REPLY_CONTEXT_CHARS) ?? null,
  };
}
