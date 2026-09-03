import { describe, expect, test } from "vitest";
import { ClaimType, ClaimVerdict } from "@/lib/enums/claims";
import { toAdjudicationFixture } from "@/lib/helpers/bakeoff/to-adjudication-fixture";
import { toAdjudicationFixtureDraft } from "@/lib/helpers/bakeoff/to-adjudication-fixture-draft";
import { buildClaimAdjudicationMessages } from "@/lib/helpers/verification/build-claim-adjudication-messages";
import { readClaimEvidenceBundleDefect } from "@/lib/helpers/verification/read-claim-evidence-bundle-defect";
import { resolveAdjudicationCitations } from "@/lib/helpers/verification/resolve-adjudication-citations";
import {
  adjudicationFixtureSchema,
  adjudicationFixtureSetSchema,
} from "@/lib/schemas";
import type { ExportedClaimEvidence } from "@/lib/types/bakeoff";
import type {
  ClaimEvidenceBundle,
  ClaimEvidenceCommit,
  ClaimEvidenceRepository,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildRepository(number: number): ClaimEvidenceRepository {
  return {
    number,
    githubRepositoryId: `repo-${number}`,
    nameWithOwner: `wren-ashby/repo-${number}`,
    description: "A repository",
    topics: ["go"],
    primaryLanguage: "Go",
    stargazerCount: 12,
    isOwnedByCandidate: true,
    isArchived: false,
    candidateCommitCount: 40,
    totalCommitCount: 40,
    isCommitHistorySynced: true,
    isCommitHistoryTruncated: false,
    commitsInRange: 30,
    commitsOutOfRange: 10,
  };
}

function buildCommit(number: number): ClaimEvidenceCommit {
  return {
    number,
    githubCommitId: `commit-${number}`,
    repositoryNumber: 1,
    authoredAtIso: "2024-05-02T10:00:00.000Z",
    isInRange: true,
    message: `Commit number ${number}`,
  };
}

function buildBundle(): ClaimEvidenceBundle {
  return {
    profileClaimId: "claim-1",
    statement: "Used Go professionally",
    subject: "Go",
    normalizedSubject: "go",
    window: {
      fromIso: "2023-01-01T00:00:00.000Z",
      untilIso: "2025-01-01T00:00:00.000Z",
      isUnbounded: false,
      isOpenEnded: false,
      monthCount: 24,
    },
    coverage: {
      hasGithubAccount: true,
      login: "wren-ashby",
      lastSyncedAtIso: "2026-01-01T00:00:00.000Z",
      repositoryCount: 4,
      evidenceRepositoryCount: 2,
      privateRepositoryCount: 1,
      forkRepositoryCount: 1,
      archivedRepositoryCount: 0,
      commitSyncedRepositoryCount: 2,
      commitUnsyncedRepositoryCount: 0,
      commitTruncatedRepositoryCount: 0,
      repositoryListTruncated: false,
      syncedRepositoryLimit: 100,
      perRepositoryCommitLimit: 1000,
      includedCommitCount: 80,
      excludedCommitCount: 0,
      excludedBulkImportCommitCount: 0,
      excludedImplausibleCadenceCommitCount: 0,
      earliestCommitAtIso: "2022-01-01T00:00:00.000Z",
      latestCommitAtIso: "2025-06-01T00:00:00.000Z",
    },
    repositories: [buildRepository(1), buildRepository(2)],
    commits: [buildCommit(1), buildCommit(2)],
    omittedRepositoryCount: 0,
    facts: {
      claimType: ClaimType.Technology,
      matchedLanguageNames: ["Go"],
      languageByteCount: 90_000,
      languageRepositoryCount: 2,
      primaryLanguageRepositoryCount: 2,
      textualMentionRepositoryNumbers: [1],
      commits: {
        inRange: 60,
        beforeRange: 20,
        afterRange: 0,
        excludedInRange: 0,
        excludedOutOfRange: 0,
        repositoryCountInRange: 2,
        firstAtIso: "2022-01-01T00:00:00.000Z",
        lastAtIso: "2025-06-01T00:00:00.000Z",
        firstInRangeAtIso: "2023-02-01T00:00:00.000Z",
        lastInRangeAtIso: "2024-11-01T00:00:00.000Z",
        activeMonthsInRange: 18,
      },
    },
    evidenceVersion: 1,
    gatheredAtIso: "2026-01-01T00:00:00.000Z",
  };
}

function buildExported(): ExportedClaimEvidence {
  return {
    candidateProfileId: "candidate-1",
    producedVerdict: ClaimVerdict.Corroborated,
    claim: {
      id: "claim-1",
      claimType: ClaimType.Technology,
      statement: "Used Go professionally",
      subject: "Go",
      normalizedSubject: "go",
      assertedFrom: new Date("2023-01-01T00:00:00.000Z"),
      assertedUntil: new Date("2025-01-01T00:00:00.000Z"),
      isCurrent: false,
    },
    evidence: buildBundle(),
  };
}

/** Take one exported adjudication all the way to a loaded, graded fixture. */
function roundTrip(exported: ExportedClaimEvidence) {
  const draft = toAdjudicationFixtureDraft(exported);
  // JSON.parse(JSON.stringify(...)) is the file boundary, exactly.
  const onDisk = JSON.parse(JSON.stringify(draft)) as Record<string, unknown>;
  const labelled = {
    ...onDisk,
    expectedVerdict: ClaimVerdict.Corroborated,
    groundTruthNote: "Labelled in the test.",
  };

  return toAdjudicationFixture(adjudicationFixtureSchema.parse(labelled));
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("the adjudication fixture round trip", () => {
  // Byte-identical rather than deep-equal: two prompts differing only in key
  // order are a real cache miss on the provider, which is the largest unforced
  // cost in the pipeline.
  test("a fixture renders the same prompt production rendered", () => {
    const exported = buildExported();
    const before = buildClaimAdjudicationMessages(exported);

    const fixture = roundTrip(exported);
    expect(fixture).not.toBe(null);
    if (fixture === null) return;

    const after = buildClaimAdjudicationMessages(fixture);
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));
  });

  // The prompt builder never reads these, so the round-trip test above cannot
  // catch a revival bug and this has to assert it directly.
  test("the claim's dates come back as Dates", () => {
    const fixture = roundTrip(buildExported());
    if (fixture === null) throw new Error("fixture did not load");

    expect(fixture.claim.assertedFrom).toBeInstanceOf(Date);
    expect(fixture.claim.assertedFrom?.toISOString()).toBe(
      "2023-01-01T00:00:00.000Z",
    );
    expect(fixture.claim.assertedUntil?.toISOString()).toBe(
      "2025-01-01T00:00:00.000Z",
    );
  });

  test("an open-ended claim keeps its null end", () => {
    const exported = buildExported();
    const fixture = roundTrip({
      ...exported,
      claim: { ...exported.claim, assertedUntil: null, isCurrent: true },
    });
    if (fixture === null) throw new Error("fixture did not load");

    expect(fixture.claim.assertedUntil).toBe(null);
  });

  test("every stored ordinal still resolves after the trip", () => {
    const fixture = roundTrip(buildExported());
    if (fixture === null) throw new Error("fixture did not load");

    const citations = resolveAdjudicationCitations({
      repositoryNumbers: fixture.evidence.repositories.map((r) => r.number),
      commitNumbers: fixture.evidence.commits.map((c) => c.number),
      evidence: fixture.evidence,
    });

    expect(citations.droppedRefCount).toBe(0);
    expect(citations.repositoryIds).toEqual(["repo-1", "repo-2"]);
    expect(citations.commitIds).toEqual(["commit-1", "commit-2"]);
  });

  test("the incumbent's answer is gone from a loaded fixture", () => {
    const fixture = roundTrip(buildExported());
    if (fixture === null) throw new Error("fixture did not load");

    expect("producedVerdict" in fixture).toBe(false);
    // @ts-expect-error the loader's type must make this unreadable, not merely absent
    expect(fixture.producedVerdict).toBeUndefined();
  });

  test("an unjudged draft does not become a graded fixture", () => {
    const draft = adjudicationFixtureSchema.parse(
      JSON.parse(JSON.stringify(toAdjudicationFixtureDraft(buildExported()))),
    );

    expect(toAdjudicationFixture(draft)).toBe(null);
  });
});

describe("readClaimEvidenceBundleDefect", () => {
  test("a well-formed bundle has no defect", () => {
    expect(readClaimEvidenceBundleDefect(buildBundle())).toBe(null);
  });

  // The hand-editing failure mode: deleting a row without renumbering offers the
  // model 1, 2, 4, and a model citing 3 is then scored as hallucinating.
  test("an ordinal gap is named", () => {
    const bundle = {
      ...buildBundle(),
      commits: [buildCommit(1), buildCommit(3)],
    };

    expect(readClaimEvidenceBundleDefect(bundle)).toBe(
      "commits[1].number must be 2",
    );
  });

  test("a commit pointing at no repository is named", () => {
    const bundle = {
      ...buildBundle(),
      commits: [{ ...buildCommit(1), repositoryNumber: 9 }],
    };

    expect(readClaimEvidenceBundleDefect(bundle)).toBe(
      "commits[0].repositoryNumber points at no repository",
    );
  });

  // A missing scalar renders the word "undefined" into the prompt and returns
  // normally, so presence is the thing that has to be checked here.
  test("a missing coverage key is named rather than silently rendered", () => {
    const bundle = buildBundle();
    const { commitTruncatedRepositoryCount: _dropped, ...coverage } =
      bundle.coverage;

    expect(readClaimEvidenceBundleDefect({ ...bundle, coverage })).toBe(
      "coverage.commitTruncatedRepositoryCount is missing",
    );
  });

  test("a missing facts key is named", () => {
    const bundle = buildBundle();
    const { languageByteCount: _dropped, ...facts } = bundle.facts as Record<
      string,
      unknown
    >;

    expect(readClaimEvidenceBundleDefect({ ...bundle, facts })).toBe(
      "facts.languageByteCount is missing",
    );
  });

  test("a claim type with no evidence shape is named", () => {
    const bundle = buildBundle();

    expect(
      readClaimEvidenceBundleDefect({
        ...bundle,
        facts: { ...bundle.facts, claimType: ClaimType.Outcome },
      }),
    ).toBe("facts.claimType outcome has no evidence shape");
  });

  // The prompt renders no citables at all without a repository, so a bundle of
  // this shape offers commit numbers the model never sees.
  test("commits with no repositories are rejected", () => {
    const bundle = { ...buildBundle(), repositories: [] };

    expect(readClaimEvidenceBundleDefect(bundle)).toBe(
      "commits are offered but no repository is, so the prompt renders neither",
    );
  });

  test("a bundle with neither repositories nor commits is allowed", () => {
    const bundle = { ...buildBundle(), repositories: [], commits: [] };

    expect(readClaimEvidenceBundleDefect(bundle)).toBe(null);
  });

  test("a non-object is named rather than thrown on", () => {
    expect(readClaimEvidenceBundleDefect(null)).toBe("bundle is not an object");
    expect(readClaimEvidenceBundleDefect([])).toBe("bundle is not an object");
  });
});

describe("adjudicationFixtureSchema", () => {
  /** Build a labelled fixture record, before parsing, with one field overridden. */
  function buildRecord(overrides: Record<string, unknown> = {}) {
    return {
      ...JSON.parse(JSON.stringify(toAdjudicationFixtureDraft(buildExported()))),
      expectedVerdict: ClaimVerdict.Corroborated,
      groundTruthNote: "Labelled in the test.",
      ...overrides,
    };
  }

  test("a labelled fixture parses", () => {
    expect(adjudicationFixtureSchema.safeParse(buildRecord()).success).toBe(true);
  });

  // The prompt takes its heading from the claim and its body from the bundle, so
  // a mismatch renders one type's heading over another type's facts.
  test("facts must discriminate on the claim's own type", () => {
    const record = buildRecord();
    const parsed = adjudicationFixtureSchema.safeParse({
      ...record,
      claim: { ...record.claim, claimType: ClaimType.Ownership },
    });

    expect(parsed.success).toBe(false);
  });

  // Tolerating a contradiction on a claim that is not contradicted would exempt
  // the exact failure the headline metric exists to measure.
  test("contradicted is never an acceptable alternative", () => {
    const parsed = adjudicationFixtureSchema.safeParse(
      buildRecord({ acceptableVerdicts: [ClaimVerdict.Contradicted] }),
    );

    expect(parsed.success).toBe(false);
  });

  test("a truly contradicted fixture may still expect contradicted", () => {
    const parsed = adjudicationFixtureSchema.safeParse(
      buildRecord({
        expectedVerdict: ClaimVerdict.Contradicted,
        acceptableVerdicts: [],
      }),
    );

    expect(parsed.success).toBe(true);
  });

  test("the acceptable set may not repeat the expected verdict", () => {
    const parsed = adjudicationFixtureSchema.safeParse(
      buildRecord({ acceptableVerdicts: [ClaimVerdict.Corroborated] }),
    );

    expect(parsed.success).toBe(false);
  });

  test("a bundle filed under the wrong claim is rejected", () => {
    const record = buildRecord();
    const parsed = adjudicationFixtureSchema.safeParse({
      ...record,
      claim: { ...record.claim, id: "some-other-claim" },
    });

    expect(parsed.success).toBe(false);
  });

  test("duplicate ids fail the set rather than the row", () => {
    const record = buildRecord();
    const parsed = adjudicationFixtureSetSchema.safeParse([record, record]);

    expect(parsed.success).toBe(false);
  });
});
