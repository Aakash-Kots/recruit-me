import type { SessionMessage } from "./session-message.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JsonParse = {
  value: unknown;
  error: string | null;
};

/** One turn's answer, or why the last JSON it tried to write did not parse. */
export type ExtractedReviewAnswer = {
  answer: unknown;
  parseError: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FENCED_BLOCK = /```(?:json)?[ \t]*\n([\s\S]*?)```/g;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The parsed JSON, or the parser's complaint. */
function parseJson(text: string): JsonParse {
  try {
    return { value: JSON.parse(text), error: null };
  } catch (error) {
    return {
      value: undefined,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

// A bare reply comes last, so a whole-reply JSON answer whose strings hold a
// fenced example still wins over the example.
/** Every JSON value a reply's text tries to carry, in order: fenced blocks, then the bare reply. */
function parseJsonCandidates(text: string): JsonParse[] {
  const fenced = [...text.matchAll(FENCED_BLOCK)].map((match) => parseJson(match[1] ?? ""));
  const trimmed = text.trim();
  return trimmed.startsWith("{") ? [...fenced, parseJson(trimmed)] : fenced;
}

/** The last JSON value the assistant's replies in one turn carry, or the last parse error when none parsed. */
export function extractReviewAnswer(turn: readonly SessionMessage[]): ExtractedReviewAnswer {
  const candidates = turn
    .filter(({ info }) => info.role === "assistant")
    .flatMap(({ parts }) =>
      parts.flatMap((part) => (part.type === "text" && !part.synthetic ? [part.text] : [])),
    )
    .flatMap(parseJsonCandidates);
  const parsed = candidates.findLast(({ error }) => error === null);
  return parsed === undefined
    ? { answer: undefined, parseError: candidates.at(-1)?.error ?? null }
    : { answer: parsed.value, parseError: null };
}
