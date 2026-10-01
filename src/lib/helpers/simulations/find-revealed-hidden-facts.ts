import {
  SIMULATION_HIDDEN_FACT_MIN_TOKEN_CHARS,
  SIMULATION_HIDDEN_FACT_REVEAL_TOKEN_RATIO,
} from "@/lib/constants/simulations";
import type {
  FindRevealedHiddenFactsInput,
  SimulationRevealedHiddenFact,
} from "@/lib/types/simulations";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Long enough to pass the length floor yet say nothing about which fact it is.
const FILLER_WORDS: ReadonlySet<string> = new Set([
  "about",
  "after",
  "also",
  "been",
  "before",
  "could",
  "does",
  "from",
  "have",
  "into",
  "just",
  "only",
  "should",
  "that",
  "their",
  "them",
  "then",
  "there",
  "they",
  "this",
  "were",
  "what",
  "when",
  "which",
  "will",
  "with",
  "would",
  "your",
]);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Lowercased words with punctuation dropped, so "Order #1234," and "order 1234" compare equal. */
function toWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((word) => word !== "");
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Approximate by design: the caller paraphrases, so a fact counts as out when
// its words appear verbatim or enough of its key words were said at all.
/** Which of a scenario's hidden facts a Test call's caller has said so far. */
export function findRevealedHiddenFacts({
  hiddenFacts,
  personaLines,
}: FindRevealedHiddenFactsInput): SimulationRevealedHiddenFact[] {
  const spokenWords = toWords(personaLines.join(" "));
  const spokenText = ` ${spokenWords.join(" ")} `;
  const spokenWordSet = new Set(spokenWords);

  return hiddenFacts
    .filter((hiddenFact) => hiddenFact.fact.trim() !== "")
    .map((hiddenFact) => {
      const factWords = toWords(hiddenFact.fact);
      const keyWords = [
        ...new Set(
          factWords.filter(
            (word) =>
              word.length >= SIMULATION_HIDDEN_FACT_MIN_TOKEN_CHARS &&
              !FILLER_WORDS.has(word),
          ),
        ),
      ];
      const saidKeyWords = keyWords.filter((word) => spokenWordSet.has(word));
      const isRevealed =
        spokenText.includes(` ${factWords.join(" ")} `) ||
        (keyWords.length > 0 &&
          saidKeyWords.length / keyWords.length >=
            SIMULATION_HIDDEN_FACT_REVEAL_TOKEN_RATIO);
      return { hiddenFact, isRevealed };
    });
}
