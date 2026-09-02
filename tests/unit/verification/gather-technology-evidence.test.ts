import { describe, expect, test } from "vitest";
import { ClaimType } from "@/lib/enums/claims";
import { buildGithubEvidenceCorpus } from "@/lib/helpers/verification/build-github-evidence-corpus";
import { gatherTechnologyEvidence } from "@/lib/helpers/verification/gather-technology-evidence";
import { resolveClaimEvidenceWindow } from "@/lib/helpers/verification/resolve-claim-evidence-window";
import type {
  GithubEvidenceCommitRow,
  GithubEvidenceRepositoryRow,
  GithubEvidenceSource,
  TechnologyEvidenceFacts,
  VerifiableClaim,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const GATHERED_AT = new Date("2026-03-01T00:00:00.000Z");

function buildRepository(
  overrides: Partial<GithubEvidenceRepositoryRow> = {},
): GithubEvidenceRepositoryRow {
  return {
    id: "repo-go",
    ownerLogin: "octocat",
    name: "gateway",
    description: null,
    topics: [],
    isFork: false,
    isPrivate: false,
    isArchived: false,
    stargazerCount: 0,
    primaryLanguage: "Go",
    commitsSyncedThroughAt: new Date("2026-01-01T00:00:00.000Z"),
    commitHistoryTruncated: false,
    totalCommitCount: 100,
    candidateCommitCount: 100,
    ...overrides,
  };
}

function buildCommits(
  repositoryId: string,
  isoDates: string[],
): GithubEvidenceCommitRow[] {
  return isoDates.map((iso, index) => ({
    id: `${repositoryId}-${index}`,
    githubRepositoryId: repositoryId,
    authoredAt: new Date(iso),
    exclusionReason: null,
  }));
}

function gather(source: Partial<GithubEvidenceSource>, subject = "Go") {
  const claim: VerifiableClaim = {
    id: "claim-1",
    claimType: ClaimType.Technology,
    statement: `Built services in ${subject}`,
    subject,
    normalizedSubject: subject.toLowerCase(),
    assertedFrom: new Date("2022-01-01T00:00:00.000Z"),
    assertedUntil: new Date("2024-03-01T00:00:00.000Z"),
    isCurrent: false,
  };

  const corpus = buildGithubEvidenceCorpus({
    hasSyncedAccount: true,
    login: "octocat",
    lastSyncedAt: new Date("2026-01-01T00:00:00.000Z"),
    repositoryListTruncated: false,
    repositories: [],
    languages: [],
    commits: [],
    ...source,
  });

  const selection = gatherTechnologyEvidence({
    claim,
    corpus,
    window: resolveClaimEvidenceWindow({ claim, gatheredAt: GATHERED_AT }),
    domainMatches: [],
  });

  return { selection, facts: selection.facts as TechnologyEvidenceFacts };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("gatherTechnologyEvidence", () => {
  // Row one of the doc's worked examples: direct, substantial, in-window.
  test("in-period activity in the claimed language is reported as such", () => {
    const { facts } = gather({
      repositories: [buildRepository()],
      languages: [
        { githubRepositoryId: "repo-go", language: "Go", byteCount: 1_840_221 },
      ],
      commits: buildCommits("repo-go", [
        "2023-04-11",
        "2023-06-11",
        "2022-02-01",
      ]),
    });

    expect(facts.commits.inRange).toBe(3);
    expect(facts.commits.beforeRange).toBe(0);
    expect(facts.languageByteCount).toBe(1_840_221);
    expect(facts.matchedLanguageNames).toEqual(["Go"]);
  });

  // The single most important case in the PR, and the one with real human cost
  // if it regresses. No trace of the language anywhere is absence, and the
  // facts must offer nothing a model could read as positive conflict.
  test("a language with no public trace yields absence, not conflict", () => {
    const { facts } = gather({
      repositories: [
        buildRepository({ id: "repo-ts", primaryLanguage: "TypeScript" }),
      ],
      languages: [
        {
          githubRepositoryId: "repo-ts",
          language: "TypeScript",
          byteCount: 900_000,
        },
      ],
      commits: buildCommits("repo-ts", ["2023-04-11", "2023-05-11"]),
    });

    expect(facts.languageRepositoryCount).toBe(0);
    expect(facts.commits.inRange).toBe(0);
    // Nothing outside the period either: there is no conflict to find, only
    // silence, and the bundle says exactly that.
    expect(facts.commits.beforeRange).toBe(0);
    expect(facts.commits.afterRange).toBe(0);
    expect(facts.commits.firstAtIso).toBeNull();
  });

  // The other side of the same boundary: activity that exists but lands wholly
  // outside the claimed period is positive conflict, and it has to be visible.
  test("activity only outside the claimed period is exposed as conflict", () => {
    const { facts } = gather({
      repositories: [buildRepository()],
      languages: [
        { githubRepositoryId: "repo-go", language: "Go", byteCount: 500_000 },
      ],
      commits: buildCommits("repo-go", [
        "2019-01-11",
        "2019-06-11",
        "2019-09-11",
      ]),
    });

    expect(facts.commits.inRange).toBe(0);
    expect(facts.commits.beforeRange).toBe(3);
    expect(facts.commits.firstAtIso?.slice(0, 4)).toBe("2019");
  });

  // GitHub has no language for a framework, so a Kubernetes or React claim can
  // only land through prose. Kept separate because it is an adjacent signal,
  // not the thing itself — which is what makes partially_corroborated reachable.
  test("a prose-only mention is kept apart from a measured language", () => {
    const { facts, selection } = gather(
      {
        repositories: [
          buildRepository({
            id: "repo-infra",
            name: "kubernetes-config",
            primaryLanguage: "HCL",
          }),
        ],
        languages: [
          {
            githubRepositoryId: "repo-infra",
            language: "HCL",
            byteCount: 40_000,
          },
        ],
        commits: buildCommits("repo-infra", ["2023-04-11"]),
      },
      "kubernetes",
    );

    expect(facts.languageRepositoryCount).toBe(0);
    expect(facts.textualMentionRepositoryNumbers).toEqual([1]);
    // Its commits do not count as use of the technology, or the weaker signal
    // would be laundered into the stronger one.
    expect(facts.commits.inRange).toBe(0);
    expect(selection.repositories).toHaveLength(1);
  });

  test("repositories are numbered from one so a citation can resolve", () => {
    const { selection } = gather({
      repositories: [
        buildRepository(),
        buildRepository({ id: "repo-go-2", name: "worker" }),
      ],
      languages: [
        { githubRepositoryId: "repo-go", language: "Go", byteCount: 500_000 },
        { githubRepositoryId: "repo-go-2", language: "Go", byteCount: 100_000 },
      ],
      commits: buildCommits("repo-go", ["2023-04-11"]),
    });

    expect(selection.repositories.map((entry) => entry.number)).toEqual([1, 2]);
  });

  test("primary-language repositories are counted separately from any use", () => {
    const { facts } = gather({
      repositories: [
        buildRepository(),
        buildRepository({
          id: "repo-mixed",
          name: "mixed",
          primaryLanguage: "TypeScript",
        }),
      ],
      languages: [
        { githubRepositoryId: "repo-go", language: "Go", byteCount: 500_000 },
        { githubRepositoryId: "repo-mixed", language: "Go", byteCount: 200_000 },
        {
          githubRepositoryId: "repo-mixed",
          language: "TypeScript",
          byteCount: 300_000,
        },
      ],
      commits: [],
    });

    expect(facts.languageRepositoryCount).toBe(2);
    expect(facts.primaryLanguageRepositoryCount).toBe(1);
  });
});
