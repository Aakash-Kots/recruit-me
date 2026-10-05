import {
  SUCCESS_CRITERION_MIN_WORDS,
  SUCCESS_CRITERION_QUALITY_TERMS,
  SUCCESS_CRITERION_VAGUE_TERMS,
} from "@/lib/constants/success-criteria";
import { SuccessCriterionLintKind } from "@/lib/enums/success-criteria";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Built once at module load; `toTermPattern` is a hoisted declaration below.
const QUALITY_PATTERN = toTermPattern(SUCCESS_CRITERION_QUALITY_TERMS);

const VAGUE_PATTERN = toTermPattern(SUCCESS_CRITERION_VAGUE_TERMS);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Letters and hyphens bound a word, so "cleanup" never reads as "clean" and
// "well-tested" stays one term; a multi-word term matches across any spacing.
/** One case-insensitive, whole-word pattern matching any of the terms. */
function toTermPattern(terms: readonly string[]): RegExp {
  const alternatives = terms.map((term) =>
    term
      .split(/\s+/)
      .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("\\s+"),
  );
  return new RegExp(
    `(?<![\\p{L}-])(?:${alternatives.join("|")})(?![\\p{L}-])`,
    "iu",
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Quality is checked first, so "Code is clean and works well" reads as the
// quality statement it mostly is. A blank row is dropped on save, so never linted.
/** Why a criterion reads as weak by word list alone, or null when nothing fires. */
export function lintSuccessCriterion(
  text: string,
): SuccessCriterionLintKind | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  if (QUALITY_PATTERN.test(trimmed))
    return SuccessCriterionLintKind.QualityStatement;
  if (VAGUE_PATTERN.test(trimmed)) return SuccessCriterionLintKind.Vague;
  if (trimmed.split(/\s+/).length < SUCCESS_CRITERION_MIN_WORDS)
    return SuccessCriterionLintKind.Vague;
  return null;
}
