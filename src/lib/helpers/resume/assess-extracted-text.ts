import {
  RESUME_MAX_NON_PRINTABLE_RATIO,
  RESUME_MAX_SINGLE_CHARACTER_TOKEN_RATIO,
  RESUME_MAX_VOWELLESS_TOKEN_RATIO,
  RESUME_MIN_CHARACTERS_PER_PAGE,
  RESUME_MIN_EXTRACTED_CHARACTERS,
} from "@/lib/constants/resume";
import type {
  ExtractedResumeText,
  ResumeTextAssessment,
} from "@/lib/types/resume";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Control characters plus U+FFFD, the glyph a decoder emits when it gives up.
const NON_PRINTABLE_PATTERN =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFD]/g;
const VOWEL_PATTERN = /[aeiouy]/i;
const SHORTEST_VOWEL_CHECKED_TOKEN = 4;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Share of longer mixed-case words containing no vowel at all. */
function measureVowellessTokenRatio(tokens: string[]): number {
  // All-caps tokens are skipped because HTML, SMTP, and SFTP are legitimate
  // vowelless words on a technical resume; broken glyph mapping is mixed case.
  const checked = tokens
    .map((token) => token.replace(/[^a-zA-Z]/g, ""))
    .filter(
      (token) =>
        token.length >= SHORTEST_VOWEL_CHECKED_TOKEN &&
        token !== token.toUpperCase(),
    );
  if (checked.length === 0) return 0;

  const vowelless = checked.filter((token) => !VOWEL_PATTERN.test(token));
  return vowelless.length / checked.length;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Score a text layer and decide whether it can be parsed as-is. A failing score
 * routes the document to the multimodal reader instead.
 */
export function assessExtractedText(
  extracted: ExtractedResumeText,
): ResumeTextAssessment {
  const characterCount = extracted.text.length;
  const charactersPerPage =
    extracted.pageCount && extracted.pageCount > 0
      ? characterCount / extracted.pageCount
      : null;

  const nonPrintableRatio =
    characterCount === 0
      ? 0
      : (extracted.text.match(NON_PRINTABLE_PATTERN)?.length ?? 0) /
        characterCount;

  const tokens = extracted.text.split(/\s+/).filter(Boolean);
  const singleCharacterTokenRatio =
    tokens.length === 0
      ? 0
      : tokens.filter((token) => token.length === 1).length / tokens.length;

  const diagnostics = {
    characterCount,
    pageCount: extracted.pageCount,
    charactersPerPage,
    nonPrintableRatio,
    vowellessTokenRatio: measureVowellessTokenRatio(tokens),
    singleCharacterTokenRatio,
    wasTruncated: extracted.wasTruncated,
  };

  const isUsable =
    characterCount >= RESUME_MIN_EXTRACTED_CHARACTERS &&
    (charactersPerPage === null ||
      charactersPerPage >= RESUME_MIN_CHARACTERS_PER_PAGE) &&
    nonPrintableRatio <= RESUME_MAX_NON_PRINTABLE_RATIO &&
    diagnostics.vowellessTokenRatio <= RESUME_MAX_VOWELLESS_TOKEN_RATIO &&
    singleCharacterTokenRatio <= RESUME_MAX_SINGLE_CHARACTER_TOKEN_RATIO;

  return { isUsable, diagnostics };
}
