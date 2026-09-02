import { MODEL_QUERY_UNDERSTANDING } from "@/lib/constants/models";
import { SEARCH_QUERY_UNDERSTANDING_TIMEOUT_MS } from "@/lib/constants/search";
import { LlmCallStage, ReasoningEffort } from "@/lib/enums/ai";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import { buildQueryUnderstandingMessages } from "@/lib/helpers/search/build-query-understanding-messages";
import { type SearchIntent, searchIntentSchema } from "@/lib/schemas";
import { createStructuredCompletion } from "@/server/ai/structured-completion";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UnderstandQueryInput = {
  rawQuery: string;
  /** Cancels the parse when the searcher navigates away or closes the tab. */
  signal?: AbortSignal;
};

type NormalizeIntentInput = {
  intent: SearchIntent;
  rawQuery: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Repair a parsed intent into the exact shapes retrieval can match against. */
function normalizeIntent(input: NormalizeIntentInput): SearchIntent {
  const { intent, rawQuery } = input;

  return {
    ...intent,
    // Normalized here and nowhere else. profile_chunk.languages stores
    // normalizeSkillName output, so a raw "Go" off the model matches no row at
    // all — and an unmatched filter reads as an empty corpus, not as a bug.
    languages: [
      ...new Set(
        intent.languages
          .map(normalizeSkillName)
          .filter((language) => language.length > 0),
      ),
    ],
    // A blank phrase embeds to noise and yields an empty tsquery, so both paths
    // would return nothing without either of them erroring.
    semanticQuery: intent.semanticQuery.trim() || rawQuery.trim(),
    minYearsExperience:
      Number.isFinite(intent.minYearsExperience) &&
      (intent.minYearsExperience ?? -1) >= 0
        ? Math.trunc(intent.minYearsExperience ?? 0)
        : null,
    locations: intent.locations
      .map((location) => location.trim())
      .filter((location) => location.length > 0),
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Parse recruiter prose into filters and a phrase to embed. Low reasoning effort
 * is deliberate: this is a small, well-specified parse, and it is the one stage
 * a person is waiting on.
 */
export async function understandQuery(
  input: UnderstandQueryInput,
): Promise<SearchIntent> {
  const completion = await createStructuredCompletion({
    model: MODEL_QUERY_UNDERSTANDING,
    schema: searchIntentSchema,
    schemaName: "search_intent",
    stage: LlmCallStage.QueryUnderstanding,
    reasoningEffort: ReasoningEffort.Low,
    messages: buildQueryUnderstandingMessages(input.rawQuery),
    timeoutMs: SEARCH_QUERY_UNDERSTANDING_TIMEOUT_MS,
    signal: input.signal,
  });

  return normalizeIntent({
    intent: completion.data,
    rawQuery: input.rawQuery,
  });
}
