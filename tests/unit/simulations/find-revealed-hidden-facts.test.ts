import { describe, expect, test } from "vitest";
import { SIMULATION_HIDDEN_FACT_REVEAL_TOKEN_RATIO } from "@/lib/constants/simulations";
import { findRevealedHiddenFacts } from "@/lib/helpers/simulations/find-revealed-hidden-facts";
import type { SimulationHiddenFact } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Ten distinct key words: each long enough and none of them filler.
const KEY_WORDS = [
  "invoice",
  "refund",
  "duplicate",
  "statement",
  "monday",
  "manager",
  "promised",
  "callback",
  "account",
  "frozen",
] as const;

// The fewest key words a paraphrase must say to count as revealing the fact.
const KEY_WORDS_NEEDED = Math.ceil(
  SIMULATION_HIDDEN_FACT_REVEAL_TOKEN_RATIO * KEY_WORDS.length,
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildHiddenFact(fact: string, id = "hf_1"): SimulationHiddenFact {
  return { id, fact, revealWhen: "" };
}

function isRevealed(fact: string, personaLines: readonly string[]): boolean {
  const [result] = findRevealedHiddenFacts({
    hiddenFacts: [buildHiddenFact(fact)],
    personaLines,
  });
  if (!result) throw new Error("Expected one result for one non-blank fact");
  return result.isRevealed;
}

// Says the first `count` key words, in reverse so it is never a verbatim match.
function sayKeyWords(count: number): string {
  return `So ${KEY_WORDS.slice(0, count).toReversed().join(", and ")}, okay?`;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("findRevealedHiddenFacts", () => {
  test("a fact said word for word inside a longer line is revealed", () => {
    expect(
      isRevealed("The card ending 4421 was charged twice", [
        "Look, I already told you: the card ending 4421 was charged twice. Twice!",
      ]),
    ).toBe(true);
  });

  test("punctuation and case never stop a verbatim match", () => {
    expect(
      isRevealed("Order #A-1234 shipped late.", [
        "ORDER A 1234... SHIPPED LATE!!",
      ]),
    ).toBe(true);
  });

  test("a paraphrase saying enough of the key words is revealed", () => {
    expect(
      isRevealed(KEY_WORDS.join(" "), [sayKeyWords(KEY_WORDS_NEEDED)]),
    ).toBe(true);
  });

  test("a paraphrase one key word short of the ratio is not revealed", () => {
    expect(
      isRevealed(KEY_WORDS.join(" "), [sayKeyWords(KEY_WORDS_NEEDED - 1)]),
    ).toBe(false);
  });

  test("key words spread across several persona lines still count", () => {
    const said = KEY_WORDS.slice(0, KEY_WORDS_NEEDED);
    const lines = said.map((word) => `Well, ${word.toUpperCase()}.`);

    expect(isRevealed(KEY_WORDS.join(" "), lines)).toBe(true);
  });

  test("a caller who said none of the fact leaves it hidden", () => {
    expect(
      isRevealed("The card ending 4421 was charged twice", [
        "I want to speak to someone who can actually help me.",
      ]),
    ).toBe(false);
    expect(isRevealed("The card ending 4421 was charged twice", [])).toBe(
      false,
    );
  });

  test("filler words said aloud never count towards the ratio", () => {
    // Without the filler list, "they would have" would be 3 of 5 key words.
    expect(
      isRevealed("They would have refunded the account", [
        "They would have been there, they said.",
      ]),
    ).toBe(false);
  });

  test("blank facts are dropped and the rest keep their order", () => {
    const first = buildHiddenFact("Order #A-1234 shipped late", "hf_first");
    const blank = buildHiddenFact("   ", "hf_blank");
    const last = buildHiddenFact("The card was charged twice", "hf_last");

    const results = findRevealedHiddenFacts({
      hiddenFacts: [first, blank, last],
      personaLines: ["order a-1234 shipped late"],
    });

    expect(results).toEqual([
      { hiddenFact: first, isRevealed: true },
      { hiddenFact: last, isRevealed: false },
    ]);
  });
});
