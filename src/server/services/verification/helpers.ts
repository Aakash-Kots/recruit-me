import { and, asc, desc, eq, ilike, inArray, isNull, or } from "drizzle-orm";
import { CLAIM_EVIDENCE_DOMAIN_MATCH_COMMIT_LIMIT } from "@/lib/constants/verification";
import { toClaimType } from "@/lib/helpers/claims/to-claim-type";
import { toCommitExclusionReason } from "@/lib/helpers/github/to-commit-exclusion-reason";
import type {
  DomainCommitMatch,
  GithubEvidenceSource,
  VerifiableClaim,
  VerifiableClaimRow,
} from "@/lib/types/claims";
import type { DbOrTransaction } from "@/server/db/client";
import {
  githubAccount,
  githubCommit,
  githubRepository,
  githubRepositoryLanguage,
  profileClaim,
} from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FindVerifiableClaimInput = {
  candidateProfileId: string;
  profileClaimId: string;
  database: DbOrTransaction;
};

type LoadGithubEvidenceSourceInput = {
  candidateProfileId: string;
  database: DbOrTransaction;
};

type LoadDomainCommitMatchesInput = {
  repositoryIds: string[];
  terms: string[];
  database: DbOrTransaction;
};

type LoadCommitMessagesInput = {
  commitIds: string[];
  database: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The claim columns every verification read projects, kept in one place. */
export const VERIFIABLE_CLAIM_COLUMNS = {
  id: profileClaim.id,
  claimType: profileClaim.claimType,
  statement: profileClaim.statement,
  subject: profileClaim.subject,
  normalizedSubject: profileClaim.normalizedSubject,
  assertedFrom: profileClaim.assertedFrom,
  assertedUntil: profileClaim.assertedUntil,
  isCurrent: profileClaim.isCurrent,
};

const EMPTY_EVIDENCE_SOURCE: GithubEvidenceSource = {
  hasSyncedAccount: false,
  login: null,
  lastSyncedAt: null,
  repositoryListTruncated: false,
  repositories: [],
  languages: [],
  commits: [],
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Narrow one selected claim row, dropping a type no gatherer would recognise. */
export function toVerifiableClaim(
  row: VerifiableClaimRow,
): VerifiableClaim | null {
  const claimType = toClaimType(row.claimType);
  return claimType === null ? null : { ...row, claimType };
}

// Re-read at adjudication time rather than carried from the loading step: a
// re-extraction's closing sweep can still delete a claim mid-run, and writing a
// verdict against an id that has since gone only fails a foreign key.
/** Read one claim, or nothing when a re-extraction has already replaced it. */
export async function findVerifiableClaim(
  input: FindVerifiableClaimInput,
): Promise<VerifiableClaim | null> {
  const [claim] = await input.database
    .select(VERIFIABLE_CLAIM_COLUMNS)
    .from(profileClaim)
    .where(
      and(
        eq(profileClaim.id, input.profileClaimId),
        eq(profileClaim.candidateProfileId, input.candidateProfileId),
      ),
    )
    .limit(1);

  return claim ? toVerifiableClaim(claim) : null;
}

/**
 * Read a candidate's whole GitHub evidence base. Private repositories and forks
 * are read so coverage can count them; the corpus builder decides what a verdict
 * is allowed to cite.
 */
export async function loadGithubEvidenceSource(
  input: LoadGithubEvidenceSourceInput,
): Promise<GithubEvidenceSource> {
  const [account] = await input.database
    .select({
      id: githubAccount.id,
      login: githubAccount.login,
      lastSyncedAt: githubAccount.lastSyncedAt,
      repositoryListTruncated: githubAccount.repositoryListTruncated,
    })
    .from(githubAccount)
    .where(eq(githubAccount.candidateProfileId, input.candidateProfileId))
    .limit(1);

  // No connected account is a coverage fact rather than a failure, so the
  // caller can decline to spend completions on it.
  if (!account) return EMPTY_EVIDENCE_SOURCE;

  const repositories = await input.database
    .select({
      id: githubRepository.id,
      ownerLogin: githubRepository.ownerLogin,
      name: githubRepository.name,
      description: githubRepository.description,
      topics: githubRepository.topics,
      isFork: githubRepository.isFork,
      isPrivate: githubRepository.isPrivate,
      isArchived: githubRepository.isArchived,
      stargazerCount: githubRepository.stargazerCount,
      primaryLanguage: githubRepository.primaryLanguage,
      commitsSyncedThroughAt: githubRepository.commitsSyncedThroughAt,
      commitHistoryTruncated: githubRepository.commitHistoryTruncated,
      totalCommitCount: githubRepository.totalCommitCount,
      candidateCommitCount: githubRepository.candidateCommitCount,
    })
    .from(githubRepository)
    .where(eq(githubRepository.githubAccountId, account.id))
    .orderBy(desc(githubRepository.pushedAt), asc(githubRepository.id));

  const citableRepositoryIds = repositories
    .filter((repository) => !repository.isFork && !repository.isPrivate)
    .map((repository) => repository.id);

  // A candidate whose repositories are all private or all forks has an account
  // and no citable evidence, which coverage must still report.
  if (citableRepositoryIds.length === 0) {
    return {
      ...EMPTY_EVIDENCE_SOURCE,
      hasSyncedAccount: true,
      login: account.login,
      lastSyncedAt: account.lastSyncedAt,
      repositoryListTruncated: account.repositoryListTruncated,
      repositories,
    };
  }

  // Explicit ids rather than a join through github_repository: they give the
  // planner a nested loop over the (repository, authored_at) index, where a
  // three-table join invites a sequential scan once github_commit is large.
  const [languages, commits] = await Promise.all([
    input.database
      .select({
        githubRepositoryId: githubRepositoryLanguage.githubRepositoryId,
        language: githubRepositoryLanguage.language,
        byteCount: githubRepositoryLanguage.byteCount,
      })
      .from(githubRepositoryLanguage)
      .where(
        inArray(
          githubRepositoryLanguage.githubRepositoryId,
          citableRepositoryIds,
        ),
      ),
    // exclusionReason is deliberately not filtered here: the bundle has to be
    // able to say "400 commits, of which 380 were discounted".
    input.database
      .select({
        id: githubCommit.id,
        githubRepositoryId: githubCommit.githubRepositoryId,
        authoredAt: githubCommit.authoredAt,
        exclusionReason: githubCommit.exclusionReason,
      })
      .from(githubCommit)
      .where(inArray(githubCommit.githubRepositoryId, citableRepositoryIds)),
  ]);

  return {
    hasSyncedAccount: true,
    login: account.login,
    lastSyncedAt: account.lastSyncedAt,
    repositoryListTruncated: account.repositoryListTruncated,
    repositories,
    languages,
    commits: commits.map((commit) => ({
      ...commit,
      exclusionReason: toCommitExclusionReason(commit.exclusionReason),
    })),
  };
}

/**
 * Read the commits whose message names any domain term. The only unindexable
 * scan in the pipeline, so it is bounded and its cap is reported: SQL narrows
 * here and whole-token matching decides afterwards.
 */
export async function loadDomainCommitMatches(
  input: LoadDomainCommitMatchesInput,
): Promise<DomainCommitMatch[]> {
  const [firstTerm, ...restTerms] = input.terms;
  if (input.repositoryIds.length === 0 || firstTerm === undefined) return [];

  const rows = await input.database
    .select({
      id: githubCommit.id,
      githubRepositoryId: githubCommit.githubRepositoryId,
      authoredAt: githubCommit.authoredAt,
      message: githubCommit.message,
    })
    .from(githubCommit)
    .where(
      and(
        inArray(githubCommit.githubRepositoryId, input.repositoryIds),
        isNull(githubCommit.exclusionReason),
        or(
          ilike(githubCommit.message, `%${firstTerm}%`),
          ...restTerms.map((term) => ilike(githubCommit.message, `%${term}%`)),
        ),
      ),
    )
    .orderBy(desc(githubCommit.authoredAt), asc(githubCommit.id))
    .limit(CLAIM_EVIDENCE_DOMAIN_MATCH_COMMIT_LIMIT);

  return rows.map((row) => ({
    id: row.id,
    githubRepositoryId: row.githubRepositoryId,
    authoredAtMs: row.authoredAt.getTime(),
    message: row.message,
  }));
}

// Read only for the handful of exemplars a bundle actually shows. Message text
// is the largest thing in the pipeline, so the corpus carries none of it.
/** Read the messages of the commits selected as citable exemplars. */
export async function loadCommitMessages(
  input: LoadCommitMessagesInput,
): Promise<Record<string, string>> {
  if (input.commitIds.length === 0) return {};

  const rows = await input.database
    .select({ id: githubCommit.id, message: githubCommit.message })
    .from(githubCommit)
    .where(inArray(githubCommit.id, input.commitIds));

  return Object.fromEntries(rows.map((row) => [row.id, row.message]));
}
