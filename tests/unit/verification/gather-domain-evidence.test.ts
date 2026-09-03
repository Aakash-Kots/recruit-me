import { describe, expect, test } from "vitest";
import { CLAIM_EVIDENCE_DOMAIN_MATCH_COMMIT_LIMIT } from "@/lib/constants/verification";
import { ClaimEvidenceMatchField, ClaimType } from "@/lib/enums/claims";
import { buildGithubEvidenceCorpus } from "@/lib/helpers/verification/build-github-evidence-corpus";
import { gatherDomainEvidence } from "@/lib/helpers/verification/gather-domain-evidence";
import { resolveClaimEvidenceWindow } from "@/lib/helpers/verification/resolve-claim-evidence-window";
import type {
  DomainCommitMatch,
  DomainEvidenceFacts,
  GithubEvidenceRepositoryRow,
  GithubEvidenceSource,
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
    id: "repo-payments",
    ownerLogin: "octocat",
    name: "payments",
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

function buildMatch(
  id: string,
  repositoryId: string,
  iso: string,
  message: string,
): DomainCommitMatch {
  return {
    id,
    githubRepositoryId: repositoryId,
    authoredAtMs: Date.parse(iso),
    message,
  };
}

function gather(
  source: Partial<GithubEvidenceSource>,
  domainMatches: DomainCommitMatch[] = [],
  subject = "payments",
) {
  const claim: VerifiableClaim = {
    id: "claim-1",
    claimType: ClaimType.Domain,
    statement: `Worked on ${subject}`,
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

  const selection = gatherDomainEvidence({
    claim,
    corpus,
    window: resolveClaimEvidenceWindow({ claim, gatheredAt: GATHERED_AT }),
    domainMatches,
  });

  return { selection, facts: selection.facts as DomainEvidenceFacts };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("gatherDomainEvidence", () => {
  // The SQL scan that produces these rows is a substring match, so a commit
  // about sharding genuinely arrives for the term "harding". This filter is the
  // only thing standing between that and a domain claim corroborated by noise.
  test("a term is counted only where a commit names it as a whole token", () => {
    const { facts } = gather(
      { repositories: [buildRepository({ name: "harding" })] },
      [
        buildMatch("c1", "repo-payments", "2023-04-11", "Add sharding to writes"),
        buildMatch("c2", "repo-payments", "2023-05-11", "Tune sharding fanout"),
        buildMatch("c3", "repo-payments", "2023-06-11", "Ship harding rollout"),
      ],
      "harding",
    );

    const [frequency] = facts.termFrequencies;
    expect(frequency?.term).toBe("harding");
    expect(frequency?.commitCount).toBe(1);
    expect(facts.matchedCommitCount).toBe(1);
  });

  test("a term's frequency spans every repository and date that named it", () => {
    const { facts } = gather(
      {
        repositories: [
          buildRepository(),
          buildRepository({ id: "repo-ledger", name: "ledger" }),
        ],
      },
      [
        buildMatch("c1", "repo-payments", "2023-04-11", "Retry failed payments"),
        buildMatch("c2", "repo-ledger", "2023-09-11", "Reconcile payments"),
        buildMatch("c3", "repo-ledger", "2022-02-11", "Backfill payments"),
      ],
    );

    expect(facts.termFrequencies).toEqual([
      {
        term: "payments",
        commitCount: 3,
        repositoryCount: 2,
        firstAtIso: "2022-02-11T00:00:00.000Z",
        lastAtIso: "2023-09-11T00:00:00.000Z",
      },
    ]);
    expect(facts.matchedFields).toContain(ClaimEvidenceMatchField.CommitMessage);
  });

  // The undercutting fact. A corpus that touches none of the terms is weak
  // counter-evidence, and it is only counter-evidence if the model can see it.
  test("repositories touching none of the terms are counted, not dropped", () => {
    const { facts } = gather({
      repositories: [
        buildRepository(),
        buildRepository({ id: "repo-notes", name: "notes" }),
        buildRepository({ id: "repo-dotfiles", name: "dotfiles" }),
      ],
    });

    expect(facts.matchedRepositoryNumbers).toEqual([1]);
    expect(facts.unmatchedRepositoryCount).toBe(2);
  });

  // Private and forked rows never reach the corpus, so counting them here would
  // manufacture counter-evidence out of repositories nobody may cite.
  test("the unmatched count is drawn only from citable repositories", () => {
    const { facts } = gather({
      repositories: [
        buildRepository(),
        buildRepository({ id: "repo-private", name: "notes", isPrivate: true }),
        buildRepository({ id: "repo-fork", name: "dotfiles", isFork: true }),
      ],
    });

    expect(facts.unmatchedRepositoryCount).toBe(0);
  });

  test("a corpus naming nothing still reports every term at zero", () => {
    const { facts } = gather(
      { repositories: [buildRepository({ id: "repo-notes", name: "notes" })] },
      [],
      "payment reconciliation",
    );

    expect(facts.terms).toEqual(["payment", "reconciliation"]);
    expect(facts.termFrequencies.map((entry) => entry.commitCount)).toEqual([
      0, 0,
    ]);
    expect(facts.termFrequencies.map((entry) => entry.firstAtIso)).toEqual([
      null,
      null,
    ]);
    expect(facts.matchedFields).toEqual([]);
    expect(facts.unmatchedRepositoryCount).toBe(1);
  });

  // A capped scan read as absence is exactly how a real domain claim gets
  // contradicted, so the cap has to be visible in the bundle.
  test("a scan that hit the commit limit says so", () => {
    const atLimit = Array.from(
      { length: CLAIM_EVIDENCE_DOMAIN_MATCH_COMMIT_LIMIT },
      (_, index) =>
        buildMatch(
          `c${index}`,
          "repo-payments",
          "2023-04-11",
          "unrelated refactor",
        ),
    );

    expect(
      gather({ repositories: [buildRepository()] }, atLimit).facts
        .isCommitMessageScanTruncated,
    ).toBe(true);
    expect(
      gather({ repositories: [buildRepository()] }, atLimit.slice(1)).facts
        .isCommitMessageScanTruncated,
    ).toBe(false);
  });

  test("the fields a repository matched on are reported without duplication", () => {
    const { facts } = gather({
      repositories: [
        buildRepository({
          name: "ledger",
          description: "Payments reconciliation service",
          topics: ["payments"],
        }),
      ],
    });

    expect(facts.matchedFields).toEqual([
      ClaimEvidenceMatchField.RepositoryDescription,
      ClaimEvidenceMatchField.RepositoryTopic,
    ]);
  });
});
