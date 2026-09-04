import {
  RESUME_QUOTE_FUZZY_MAX_RATIO,
  RESUME_QUOTE_FUZZY_MIN_RATIO,
  RESUME_QUOTE_FUZZY_TOKEN_COUNT,
} from "@/lib/constants/resume-revision";
import type { ResumeQuoteRange } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LocateQuoteInBlockInput = {
  blockText: string;
  quote: string;
};

type NormalizedText = {
  text: string;
  /** Original index of each normalized character, so a hit maps back exactly. */
  indices: number[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CHARACTER_FOLDINGS: Record<string, string> = {
  "‘": "'",
  "’": "'",
  "“": '"',
  "”": '"',
  "–": "-",
  "—": "-",
  "−": "-",
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Fold one character to its comparable form, keeping the mapping one-to-one. */
function foldCharacter(value: string): string {
  const substituted = CHARACTER_FOLDINGS[value] ?? value;
  const lowered = substituted.toLowerCase();
  return lowered.length === 1 ? lowered : substituted;
}

/**
 * Normalize text while recording where every surviving character came from, so
 * a match found in the collapsed form maps back to real offsets in the original.
 */
function toNormalizedText(value: string): NormalizedText {
  const characters: string[] = [];
  const indices: number[] = [];
  let isAfterSpace = true;

  for (let index = 0; index < value.length; index += 1) {
    const character = value[index] ?? "";
    if (/\s/.test(character)) {
      if (isAfterSpace) continue;
      characters.push(" ");
      indices.push(index);
      isAfterSpace = true;
      continue;
    }
    characters.push(foldCharacter(character));
    indices.push(index);
    isAfterSpace = false;
  }

  while (characters.at(-1) === " ") {
    characters.pop();
    indices.pop();
  }

  return { text: characters.join(""), indices };
}

/** Turn a hit in normalized space back into a range over the original text. */
function toOriginalRange(
  normalized: NormalizedText,
  start: number,
  length: number,
): ResumeQuoteRange | null {
  const first = normalized.indices[start];
  const last = normalized.indices[start + length - 1];
  if (first === undefined || last === undefined) return null;
  return { start: first, end: last + 1 };
}

/**
 * Anchor on the quote's first and last few words and take everything between.
 * Catches a model that reproduced the ends faithfully but paraphrased the middle.
 */
function locateByEnds(
  block: NormalizedText,
  quote: string,
): ResumeQuoteRange | null {
  const tokens = quote.split(" ").filter((token) => token !== "");
  if (tokens.length <= RESUME_QUOTE_FUZZY_TOKEN_COUNT) return null;

  const head = tokens.slice(0, RESUME_QUOTE_FUZZY_TOKEN_COUNT).join(" ");
  const tail = tokens.slice(-RESUME_QUOTE_FUZZY_TOKEN_COUNT).join(" ");
  const headStart = block.text.indexOf(head);
  if (headStart === -1) return null;

  const tailStart = block.text.lastIndexOf(tail);
  if (tailStart < headStart) return null;

  const length = tailStart + tail.length - headStart;
  const ratio = length / quote.length;
  if (ratio < RESUME_QUOTE_FUZZY_MIN_RATIO) return null;
  if (ratio > RESUME_QUOTE_FUZZY_MAX_RATIO) return null;

  return toOriginalRange(block, headStart, length);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Find where a model's quote sits in a block, tolerating the drift a re-typeset
 * introduces: collapsed line wraps, curly quotes, and en dashes. Returns null
 * only when the quote is unrecognizable, which the caller reads as "highlight
 * the whole block" rather than as "drop the suggestion".
 */
export function locateQuoteInBlock(
  input: LocateQuoteInBlockInput,
): ResumeQuoteRange | null {
  if (input.quote.trim() === "") return null;

  const exact = input.blockText.indexOf(input.quote);
  if (exact !== -1) {
    return { start: exact, end: exact + input.quote.length };
  }

  const block = toNormalizedText(input.blockText);
  const quote = toNormalizedText(input.quote).text;
  if (quote === "") return null;

  const collapsed = block.text.indexOf(quote);
  if (collapsed !== -1) {
    return toOriginalRange(block, collapsed, quote.length);
  }

  return locateByEnds(block, quote);
}
