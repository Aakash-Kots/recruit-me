import { PromptIntent, PromptScope } from "@/lib/enums/capture";
import type {
  VerifiedPromptIntentLabel,
  VerifyPromptIntentLabelsInput,
} from "@/lib/types/capture-annotations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Checked against the prompt only, so a label can never rest on the agent's
// words. Every item gets a label, so a run's item count is its prompt count.
/** Keep each prompt's first label whose quote is in the prompt; make the rest unclear. */
export function verifyPromptIntentLabels({
  items,
  labels,
}: VerifyPromptIntentLabelsInput): VerifiedPromptIntentLabel[] {
  return items.map(({ turnId, promptText }, index) => {
    const label = labels.find(({ item }) => item === index + 1);
    const quote = (label?.quote ?? "").replace(/\s+/g, " ").trim();
    const isQuoted =
      quote !== "" && promptText.replace(/\s+/g, " ").includes(quote);
    return label !== undefined && isQuoted
      ? { turnId, intent: label.intent, scope: label.scope, quote }
      : {
          turnId,
          intent: PromptIntent.Unclear,
          scope: PromptScope.Unclear,
          quote: null,
        };
  });
}
