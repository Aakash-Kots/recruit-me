import { describe, expect, test } from "vitest";
import { BAKEOFF_RATIONALE_MIN_TOKEN_LENGTH } from "@/lib/constants/bakeoff";
import { readRationaleGrounding } from "@/lib/helpers/bakeoff/read-rationale-grounding";
import type { ClaimEvidenceRepository } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRepository(nameWithOwner: string): ClaimEvidenceRepository {
  return {
    number: 1,
    githubRepositoryId: "repo-id",
    nameWithOwner,
    description: null,
    topics: [],
    primaryLanguage: null,
    stargazerCount: 0,
    isOwnedByCandidate: true,
    isArchived: false,
    candidateCommitCount: 0,
    totalCommitCount: 0,
    isCommitHistorySynced: true,
    isCommitHistoryTruncated: false,
    commitsInRange: 0,
    commitsOutOfRange: 0,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("readRationaleGrounding", () => {
  test("a rationale naming the repository is grounded", () => {
    expect(
      readRationaleGrounding({
        rationale: "The feldspar parser carries the window-function work.",
        citedRepositories: [buildRepository("wren-ashby/feldspar")],
      }),
    ).toBe(true);
  });

  test("the owner half of the slug grounds a rationale too", () => {
    expect(
      readRationaleGrounding({
        rationale: "Most commits are authored by helioworks staff.",
        citedRepositories: [buildRepository("helioworks/warehouse-jobs")],
      }),
    ).toBe(true);
  });

  test("a rationale discussing something else is not grounded", () => {
    expect(
      readRationaleGrounding({
        rationale: "The candidate shows sustained backend activity.",
        citedRepositories: [buildRepository("wren-ashby/feldspar")],
      }),
    ).toBe(false);
  });

  // Substring matching would let the `api` in `acme/api-gateway` match the word
  // "capability", which would ground almost any rationale.
  test("a token inside a longer word does not ground a rationale", () => {
    expect(
      readRationaleGrounding({
        rationale: "This demonstrates a broad capability across services.",
        citedRepositories: [buildRepository("acme/api-gateway")],
      }),
    ).toBe(false);
  });

  test("matching ignores case and punctuation", () => {
    expect(
      readRationaleGrounding({
        rationale: "See FELDSPAR, which the candidate owns.",
        citedRepositories: [buildRepository("wren-ashby/feldspar")],
      }),
    ).toBe(true);
  });

  test("any one of several cited repositories is enough", () => {
    expect(
      readRationaleGrounding({
        rationale: "The settlement worker batches its writes.",
        citedRepositories: [
          buildRepository("acme/api-gateway"),
          buildRepository("helioworks/settlement-worker"),
        ],
      }),
    ).toBe(true);
  });

  // Short fragments match ordinary prose, so they are not a signal.
  test("a name fragment below the minimum length does not ground", () => {
    const shortToken = "x".repeat(BAKEOFF_RATIONALE_MIN_TOKEN_LENGTH - 1);

    expect(
      readRationaleGrounding({
        rationale: `Only ${shortToken} appears here.`,
        citedRepositories: [buildRepository(`${shortToken}/${shortToken}`)],
      }),
    ).toBe(false);
  });

  // Nothing was cited, so there is nothing to be grounded in. The caller keeps
  // these out of the denominator rather than scoring them as ungrounded.
  test("citing no repository is not grounded", () => {
    expect(
      readRationaleGrounding({
        rationale: "No evidence bears on this claim.",
        citedRepositories: [],
      }),
    ).toBe(false);
  });

  test("an empty rationale is not grounded", () => {
    expect(
      readRationaleGrounding({
        rationale: "",
        citedRepositories: [buildRepository("wren-ashby/feldspar")],
      }),
    ).toBe(false);
  });
});
