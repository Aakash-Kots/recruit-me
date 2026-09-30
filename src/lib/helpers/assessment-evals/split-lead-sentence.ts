import type { LeadSentenceSplit } from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SENTENCE_SEGMENTER = new Intl.Segmenter("en", { granularity: "sentence" });

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The segmenter follows Unicode sentence rules, so "e.g. the retry" or a
// version like "v2.1" never cuts the lead short the way a split on "." would.
/** Split a judge's paragraph into its first sentence and the rest. */
export function splitLeadSentence(paragraph: string): LeadSentenceSplit {
  const sentences = Array.from(
    SENTENCE_SEGMENTER.segment(paragraph.trim()),
    ({ segment }) => segment,
  );
  const lead = (sentences[0] ?? "").trim();
  const rest = sentences.slice(1).join("").trim();
  return { lead, rest: rest === "" ? null : rest };
}
