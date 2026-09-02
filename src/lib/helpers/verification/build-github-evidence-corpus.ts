import {
  GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT,
  GITHUB_REPOSITORY_COMMIT_LIMIT,
} from "@/lib/constants/github";
import { GithubCommitExclusionReason } from "@/lib/enums/github";
import { selectSignificantRepositoryLanguages } from "@/lib/helpers/chunks/select-significant-repository-languages";
import { normalizeSkillName } from "@/lib/helpers/resume/normalize-skill-name";
import type {
  GithubEvidenceCommit,
  GithubEvidenceCorpus,
  GithubEvidenceCoverage,
  GithubEvidenceLanguage,
  GithubEvidenceLanguageRow,
  GithubEvidenceRepository,
  GithubEvidenceRepositoryRow,
  GithubEvidenceSource,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildCoverageInput = {
  source: GithubEvidenceSource;
  evidenceRepositoryCount: number;
  commits: GithubEvidenceCommit[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Normalized on read rather than stored: SKILL_ALIASES is a living map, and a
// new alias has to take effect on the next gather run instead of needing a
// backfill of every repository ever ingested.
/** Attach the key GitHub language names and claim subjects both collapse onto. */
function toNormalizedLanguages(
  rows: GithubEvidenceLanguageRow[],
): GithubEvidenceLanguage[] {
  return rows
    .map((row) => ({
      language: row.language,
      normalizedLanguage: normalizeSkillName(row.language),
      byteCount: row.byteCount,
    }))
    .sort((left, right) => right.byteCount - left.byteCount);
}

/** Split one word at its lowercase-to-uppercase boundaries, if it has any. */
function toCaseBoundaryParts(word: string): string[] {
  const split = word.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  return split === word ? [] : split.split(" ");
}

// Owner and name are split on separators and case boundaries so `ratelimit`
// matches a claim about `rate limiting` and `go-kit` yields both halves.
//
// The unsplit word is kept alongside those halves, because splitting alone
// loses every CamelCase framework name: `SwiftUI` became `swift` + `ui`, so the
// token `swiftui` could not be produced from prose at all. GitHub has no
// language for a framework, making this set the only signal such a claim can
// ever match.
/** Reduce a repository's prose to the normalized tokens claims are matched on. */
function toNormalizedTextTokens(
  repository: GithubEvidenceRepositoryRow,
): string[] {
  const prose = [
    repository.name,
    repository.description ?? "",
    ...repository.topics,
  ].join(" ");

  const words = prose.split(/[^A-Za-z0-9+#.]+/);
  const tokens = [...words, ...words.flatMap(toCaseBoundaryParts)]
    .map((token) => normalizeSkillName(token.replace(/\.+$/, "")))
    .filter((token) => token.length > 0);

  return [...new Set(tokens)];
}

// The commit list is already sorted ascending by the caller, so the bounds are
// its ends rather than another pass over a six-figure array.
/** Count how much of a candidate's corpus never made it past ingestion caps. */
function buildCoverage(input: BuildCoverageInput): GithubEvidenceCoverage {
  const { repositories } = input.source;
  const excluded = input.commits.filter(
    (commit) => commit.exclusionReason !== null,
  );
  const earliest = input.commits.at(0)?.authoredAtMs ?? null;
  const latest = input.commits.at(-1)?.authoredAtMs ?? null;

  return {
    hasGithubAccount: input.source.login !== null,
    login: input.source.login,
    lastSyncedAtIso: input.source.lastSyncedAt?.toISOString() ?? null,
    repositoryCount: repositories.length,
    evidenceRepositoryCount: input.evidenceRepositoryCount,
    // Counted and never named: a verdict must rest on rows a disputing party can
    // be shown, but a candidate whose work is all private must not read empty.
    privateRepositoryCount: repositories.filter((row) => row.isPrivate).length,
    forkRepositoryCount: repositories.filter((row) => row.isFork).length,
    archivedRepositoryCount: repositories.filter((row) => row.isArchived).length,
    commitSyncedRepositoryCount: repositories.filter(
      (row) => row.commitsSyncedThroughAt !== null,
    ).length,
    commitUnsyncedRepositoryCount: repositories.filter(
      (row) => row.commitsSyncedThroughAt === null,
    ).length,
    commitTruncatedRepositoryCount: repositories.filter(
      (row) => row.commitHistoryTruncated,
    ).length,
    repositoryListTruncated: input.source.repositoryListTruncated,
    syncedRepositoryLimit: GITHUB_COMMIT_SYNCED_REPOSITORY_LIMIT,
    perRepositoryCommitLimit: GITHUB_REPOSITORY_COMMIT_LIMIT,
    includedCommitCount: input.commits.length - excluded.length,
    excludedCommitCount: excluded.length,
    excludedBulkImportCommitCount: excluded.filter(
      (commit) =>
        commit.exclusionReason === GithubCommitExclusionReason.BulkImport,
    ).length,
    excludedImplausibleCadenceCommitCount: excluded.filter(
      (commit) =>
        commit.exclusionReason ===
        GithubCommitExclusionReason.ImplausibleCadence,
    ).length,
    earliestCommitAtIso:
      earliest === null ? null : new Date(earliest).toISOString(),
    latestCommitAtIso: latest === null ? null : new Date(latest).toISOString(),
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * Assemble one candidate's evidence base. Forks and private repositories are
 * excluded from what a verdict may cite but still counted in coverage, so
 * absence stays distinguishable from a repository we simply cannot show.
 */
export function buildGithubEvidenceCorpus(
  source: GithubEvidenceSource,
): GithubEvidenceCorpus {
  const languagesByRepositoryId = new Map<string, GithubEvidenceLanguageRow[]>();
  for (const row of source.languages) {
    const existing = languagesByRepositoryId.get(row.githubRepositoryId) ?? [];
    languagesByRepositoryId.set(row.githubRepositoryId, [...existing, row]);
  }

  const repositories: GithubEvidenceRepository[] = source.repositories
    .filter((row) => !row.isFork && !row.isPrivate)
    .map((row) => {
      const languages = toNormalizedLanguages(
        languagesByRepositoryId.get(row.id) ?? [],
      );
      const significant = selectSignificantRepositoryLanguages({
        primaryLanguage: row.primaryLanguage,
        languages: languages.map((entry) => ({
          language: entry.language,
          byteCount: entry.byteCount,
        })),
      });

      return {
        id: row.id,
        ownerLogin: row.ownerLogin,
        name: row.name,
        description: row.description,
        topics: row.topics,
        isArchived: row.isArchived,
        isOwnedByCandidate:
          source.login !== null &&
          row.ownerLogin.toLowerCase() === source.login.toLowerCase(),
        stargazerCount: row.stargazerCount,
        primaryLanguage: row.primaryLanguage,
        totalCommitCount: row.totalCommitCount,
        candidateCommitCount: row.candidateCommitCount,
        isCommitHistorySynced: row.commitsSyncedThroughAt !== null,
        isCommitHistoryTruncated: row.commitHistoryTruncated,
        languages,
        normalizedLanguages: [
          ...new Set(significant.map((name) => normalizeSkillName(name))),
        ],
        normalizedTextTokens: toNormalizedTextTokens(row),
      };
    });

  const citableRepositoryIds = new Set(
    repositories.map((repository) => repository.id),
  );
  const commits: GithubEvidenceCommit[] = source.commits
    .filter((row) => citableRepositoryIds.has(row.githubRepositoryId))
    .map((row) => ({
      id: row.id,
      githubRepositoryId: row.githubRepositoryId,
      authoredAtMs: row.authoredAt.getTime(),
      exclusionReason: row.exclusionReason,
    }))
    .sort((left, right) => left.authoredAtMs - right.authoredAtMs);

  return {
    login: source.login,
    hasSyncedAccount: source.hasSyncedAccount,
    repositories,
    commits,
    coverage: buildCoverage({
      source,
      evidenceRepositoryCount: repositories.length,
      commits,
    }),
  };
}
