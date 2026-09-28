import type { SessionMessage } from "./session-message.ts";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FENCED_BLOCK = /```(?:json)?[ \t]*\n([\s\S]*?)```/g;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Parsed JSON, or undefined when the text is not JSON. */
function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The last JSON value a reply's text carries, fenced or bare. */
function lastJsonInText(text: string): unknown {
  const fenced = [...text.matchAll(FENCED_BLOCK)]
    .map((match) => parseJson(match[1] ?? ""))
    .filter((value) => value !== undefined);
  if (fenced.length > 0) return fenced[fenced.length - 1];
  const trimmed = text.trim();
  return trimmed.startsWith("{") ? parseJson(trimmed) : undefined;
}

/** The last JSON value the assistant's replies in one turn carry; undefined when none. */
export function extractReviewAnswer(turn: readonly SessionMessage[]): unknown {
  const texts = turn
    .filter(({ info }) => info.role === "assistant")
    .flatMap(({ parts }) =>
      parts.flatMap((part) => (part.type === "text" && !part.synthetic ? [part.text] : [])),
    );
  return texts.map(lastJsonInText).findLast((value) => value !== undefined);
}
