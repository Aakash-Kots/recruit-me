import { describe, expect, test } from "vitest";
import { ClaimGroundingError } from "@/lib/errors/claims";
import { ClaimType, ClaimVerifiability } from "@/lib/enums/claims";
import { groundExtractedClaims } from "@/lib/helpers/claims/ground-extracted-claims";
import type { ResolvedClaim } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const EXPERIENCE_ID = "experience-1";

const SOURCE_TEXT = `Senior Backend Engineer
Acme Corp
Rebuilt the payments pipeline in Go, cutting settlement time from 4 hours to 12 minutes.
Open-sourced our rate-limiting library.`;

function buildClaim(overrides: Partial<ResolvedClaim> = {}): ResolvedClaim {
  return {
    contentHash: "content-hash",
    resumeExperienceId: EXPERIENCE_ID,
    claimType: ClaimType.Technology,
    verifiability: ClaimVerifiability.Verifiable,
    statement: "Built services in Go",
    subject: "Go",
    normalizedSubject: "go",
    sourceQuote: "Rebuilt the payments pipeline in Go",
    assertedFrom: null,
    assertedUntil: null,
    isCurrent: false,
    ...overrides,
  };
}

// emittedCount defaults to the claims handed in, which is the case where nothing
// was dropped for misattribution before grounding ran.
function ground(claims: ResolvedClaim[], emittedCount = claims.length) {
  return groundExtractedClaims({
    claims,
    sourceTextByExperienceId: { [EXPERIENCE_ID]: SOURCE_TEXT },
    emittedCount,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("groundExtractedClaims", () => {
  test("a quote copied verbatim from the source is kept", () => {
    const outcome = ground([buildClaim()]);
    expect(outcome.claims).toHaveLength(1);
    expect(outcome.droppedCount).toBe(0);
  });

  test("a quote differing only in case is kept", () => {
    const outcome = ground([
      buildClaim({ sourceQuote: "REBUILT THE PAYMENTS PIPELINE IN GO" }),
    ]);
    expect(outcome.claims).toHaveLength(1);
  });

  // A PDF text layer wraps mid-sentence, so a model that reflows a quote onto
  // one line is quoting faithfully and must not be penalised for it.
  test("a quote reflowed across line breaks is kept", () => {
    const outcome = ground([
      buildClaim({ sourceQuote: "Acme Corp\n\n  Rebuilt   the payments" }),
    ]);
    expect(outcome.claims).toHaveLength(1);
  });

  test("a quote absent from the source is dropped", () => {
    const outcome = ground([
      buildClaim(),
      buildClaim({ subject: "Rust" }),
      buildClaim({ subject: "Kafka" }),
      buildClaim({ sourceQuote: "Scaled the platform to 40 million users" }),
    ]);
    expect(outcome.claims).toHaveLength(3);
    expect(outcome.droppedCount).toBe(1);
  });

  // "".includes("") is true, so an empty quote would otherwise ground against
  // any source at all and defeat the check entirely.
  test("an empty quote is dropped rather than trivially matching", () => {
    const outcome = ground([
      buildClaim(),
      buildClaim(),
      buildClaim({ sourceQuote: "   " }),
    ]);
    expect(outcome.claims).toHaveLength(2);
  });

  // The model numbers each claim's experience itself, so a number pointing at a
  // batch it was not shown is an attribution error, not a quoting one.
  test("a claim attributed to an unknown experience is dropped", () => {
    const outcome = groundExtractedClaims({
      claims: [
        buildClaim(),
        buildClaim(),
        buildClaim({ resumeExperienceId: "experience-does-not-exist" }),
      ],
      sourceTextByExperienceId: { [EXPERIENCE_ID]: SOURCE_TEXT },
      emittedCount: 3,
    });
    expect(outcome.claims).toHaveLength(2);
    expect(outcome.droppedCount).toBe(1);
  });

  // Silently returning nothing reads downstream as "this candidate claimed
  // little", which is indistinguishable from a model that has stopped working.
  test("a mostly ungrounded response fails instead of returning almost nothing", () => {
    expect(() =>
      ground([
        buildClaim({ sourceQuote: "Invented entirely" }),
        buildClaim({ sourceQuote: "Also invented" }),
      ]),
    ).toThrow(ClaimGroundingError);
  });

  test("an experience the model found nothing in is not an error", () => {
    const outcome = ground([]);
    expect(outcome.claims).toHaveLength(0);
    expect(outcome.droppedCount).toBe(0);
  });

  // Misattributed claims are filtered out upstream, so dividing by what arrives
  // would find nothing to fail on and report total failure as a bare resume.
  test("a response whose claims were all misattributed fails rather than reading as empty", () => {
    expect(() => ground([], 12)).toThrow(ClaimGroundingError);
  });

  test("droppedCount counts misattributed claims, not only ungrounded ones", () => {
    // Five emitted, one already dropped for misattribution before this ran, and
    // one of the four remaining quotes nothing in the source.
    const outcome = ground(
      [
        buildClaim(),
        buildClaim(),
        buildClaim(),
        buildClaim({ sourceQuote: "Invented entirely" }),
      ],
      5,
    );

    expect(outcome.claims).toHaveLength(3);
    expect(outcome.droppedCount).toBe(2);
  });

  // Known limitation, asserted so it is a recorded tradeoff rather than a
  // surprise: collapsing whitespace cannot rejoin a hyphen split across lines.
  test("a quote broken by PDF hyphenation is dropped", () => {
    const outcome = groundExtractedClaims({
      claims: [
        buildClaim({ sourceQuote: "Built micro" }),
        buildClaim({ sourceQuote: "services in Go" }),
        buildClaim({ sourceQuote: "microservices" }),
      ],
      sourceTextByExperienceId: {
        [EXPERIENCE_ID]: "Built micro-\nservices in Go",
      },
      emittedCount: 3,
    });
    expect(outcome.claims).toHaveLength(2);
    expect(outcome.droppedCount).toBe(1);
  });
});
