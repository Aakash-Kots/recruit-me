import { ClaimType } from "@/lib/enums/claims";
import type {
  ClaimEvidenceAuthorshipShare,
  ClaimEvidenceBundle,
  ClaimEvidenceCommit,
  ClaimEvidenceCommitCounts,
  ClaimEvidenceMonthlyActivity,
  ClaimEvidenceRepository,
  ClaimEvidenceTermFrequency,
  ClaimEvidenceWindow,
  DomainEvidenceFacts,
  GithubEvidenceCoverage,
  OwnershipEvidenceFacts,
  RoleSeniorityEvidenceFacts,
  TechnologyEvidenceFacts,
} from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Typed `Record<keyof T, true>` so the literal is exhaustive in both directions:
// a field added to the type breaks this file until it is listed, and a key that
// is not on the type does not compile. It re-declares no types and validates no
// values, so it is neither a duplicate definition nor a Zod mirror.

const WINDOW_KEYS: Record<keyof ClaimEvidenceWindow, true> = {
  fromIso: true,
  untilIso: true,
  isUnbounded: true,
  isOpenEnded: true,
  monthCount: true,
};

const COVERAGE_KEYS: Record<keyof GithubEvidenceCoverage, true> = {
  hasGithubAccount: true,
  login: true,
  lastSyncedAtIso: true,
  repositoryCount: true,
  evidenceRepositoryCount: true,
  privateRepositoryCount: true,
  forkRepositoryCount: true,
  archivedRepositoryCount: true,
  commitSyncedRepositoryCount: true,
  commitUnsyncedRepositoryCount: true,
  commitTruncatedRepositoryCount: true,
  repositoryListTruncated: true,
  syncedRepositoryLimit: true,
  perRepositoryCommitLimit: true,
  includedCommitCount: true,
  excludedCommitCount: true,
  excludedBulkImportCommitCount: true,
  excludedImplausibleCadenceCommitCount: true,
  earliestCommitAtIso: true,
  latestCommitAtIso: true,
};

const REPOSITORY_KEYS: Record<keyof ClaimEvidenceRepository, true> = {
  number: true,
  githubRepositoryId: true,
  nameWithOwner: true,
  description: true,
  topics: true,
  primaryLanguage: true,
  stargazerCount: true,
  isOwnedByCandidate: true,
  isArchived: true,
  candidateCommitCount: true,
  totalCommitCount: true,
  isCommitHistorySynced: true,
  isCommitHistoryTruncated: true,
  commitsInRange: true,
  commitsOutOfRange: true,
};

const COMMIT_KEYS: Record<keyof ClaimEvidenceCommit, true> = {
  number: true,
  githubCommitId: true,
  repositoryNumber: true,
  authoredAtIso: true,
  isInRange: true,
  message: true,
};

const COMMIT_COUNTS_KEYS: Record<keyof ClaimEvidenceCommitCounts, true> = {
  inRange: true,
  beforeRange: true,
  afterRange: true,
  excludedInRange: true,
  excludedOutOfRange: true,
  repositoryCountInRange: true,
  firstAtIso: true,
  lastAtIso: true,
  firstInRangeAtIso: true,
  lastInRangeAtIso: true,
  activeMonthsInRange: true,
};

const AUTHORSHIP_SHARE_KEYS: Record<keyof ClaimEvidenceAuthorshipShare, true> = {
  repositoryNumber: true,
  candidateCommitCount: true,
  totalCommitCount: true,
  share: true,
  isReliable: true,
};

const TERM_FREQUENCY_KEYS: Record<keyof ClaimEvidenceTermFrequency, true> = {
  term: true,
  commitCount: true,
  repositoryCount: true,
  firstAtIso: true,
  lastAtIso: true,
};

const MONTHLY_ACTIVITY_KEYS: Record<keyof ClaimEvidenceMonthlyActivity, true> = {
  monthKey: true,
  commitCount: true,
  repositoryCount: true,
};

const TECHNOLOGY_FACTS_KEYS: Record<keyof TechnologyEvidenceFacts, true> = {
  claimType: true,
  matchedLanguageNames: true,
  languageByteCount: true,
  languageRepositoryCount: true,
  primaryLanguageRepositoryCount: true,
  textualMentionRepositoryNumbers: true,
  commits: true,
};

const OWNERSHIP_FACTS_KEYS: Record<keyof OwnershipEvidenceFacts, true> = {
  claimType: true,
  matchedRepositoryNumbers: true,
  ownedRepositoryCount: true,
  contributedRepositoryCount: true,
  maxStargazerCount: true,
  soloAuthoredRepositoryCount: true,
  majorityAuthoredRepositoryCount: true,
  authorshipShares: true,
  commits: true,
};

const DOMAIN_FACTS_KEYS: Record<keyof DomainEvidenceFacts, true> = {
  claimType: true,
  terms: true,
  matchedRepositoryNumbers: true,
  matchedFields: true,
  unmatchedRepositoryCount: true,
  termFrequencies: true,
  matchedCommitCount: true,
  isCommitMessageScanTruncated: true,
  commits: true,
};

const ROLE_SENIORITY_FACTS_KEYS: Record<keyof RoleSeniorityEvidenceFacts, true> =
  {
    claimType: true,
    commits: true,
    monthlyActivity: true,
    medianCommitsPerActiveMonth: true,
    ownedRepositoryCountInRange: true,
    externalRepositoryCountInRange: true,
    externalOwnerLogins: true,
    distinctLanguagesInRange: true,
  };

const FACTS_KEYS_BY_CLAIM_TYPE: Partial<
  Record<ClaimType, Record<string, true>>
> = {
  [ClaimType.Technology]: TECHNOLOGY_FACTS_KEYS,
  [ClaimType.Ownership]: OWNERSHIP_FACTS_KEYS,
  [ClaimType.Domain]: DOMAIN_FACTS_KEYS,
  [ClaimType.RoleSeniority]: ROLE_SENIORITY_FACTS_KEYS,
};

const BUNDLE_KEYS: Record<keyof ClaimEvidenceBundle, true> = {
  profileClaimId: true,
  statement: true,
  subject: true,
  normalizedSubject: true,
  window: true,
  coverage: true,
  repositories: true,
  commits: true,
  omittedRepositoryCount: true,
  facts: true,
  evidenceVersion: true,
  gatheredAtIso: true,
};

const NESTED_ARRAY_KEYS_BY_FACTS_KEY: Record<string, Record<string, true>> = {
  authorshipShares: AUTHORSHIP_SHARE_KEYS,
  termFrequencies: TERM_FREQUENCY_KEYS,
  monthlyActivity: MONTHLY_ACTIVITY_KEYS,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Narrow an unknown to a plain object, which an array deliberately is not. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Name the first key a manifest requires and the value does not carry. */
function readMissingKey(
  value: unknown,
  keys: Record<string, true>,
  path: string,
): string | null {
  if (!isPlainObject(value)) return `${path} is not an object`;

  const missing = Object.keys(keys).find((key) => !Object.hasOwn(value, key));

  return missing === undefined ? null : `${path}.${missing} is missing`;
}

/** Check every element of an array against one manifest. */
function readArrayDefect(
  value: unknown,
  keys: Record<string, true>,
  path: string,
): string | null {
  if (!Array.isArray(value)) return `${path} is not an array`;

  return value.reduce<string | null>(
    (defect, element, index) =>
      defect ?? readMissingKey(element, keys, `${path}[${index}]`),
    null,
  );
}

/** Name the first way a facts block fails its own claim type's manifest. */
function readFactsDefect(value: unknown): string | null {
  if (!isPlainObject(value)) return "facts is not an object";

  const claimType = value.claimType;
  const keys =
    typeof claimType === "string"
      ? FACTS_KEYS_BY_CLAIM_TYPE[claimType as ClaimType]
      : undefined;

  if (keys === undefined) {
    return `facts.claimType ${String(claimType)} has no evidence shape`;
  }

  const missing = readMissingKey(value, keys, "facts");
  if (missing !== null) return missing;

  const commitCounts = readMissingKey(
    value.commits,
    COMMIT_COUNTS_KEYS,
    "facts.commits",
  );
  if (commitCounts !== null) return commitCounts;

  return Object.entries(NESTED_ARRAY_KEYS_BY_FACTS_KEY).reduce<string | null>(
    (defect, [key, elementKeys]) =>
      defect ??
      (Object.hasOwn(value, key)
        ? readArrayDefect(value[key], elementKeys, `facts.${key}`)
        : null),
    null,
  );
}

// Contiguous and 1-based because that is what the message attacher guarantees
// and what the prompt tags. A hand-edit deleting a row without renumbering
// offers the model 1, 2, 4 — and a model citing 3 is then scored as having
// hallucinated a reference, which is the metric this guard exists to protect.
/** Name the first ordinal that is not the position the prompt will print. */
function readOrdinalDefect(bundle: Record<string, unknown>): string | null {
  const repositories = bundle.repositories as ClaimEvidenceRepository[];
  const commits = bundle.commits as ClaimEvidenceCommit[];

  const repositoryGap = repositories.findIndex(
    (repository, index) => repository.number !== index + 1,
  );
  if (repositoryGap !== -1) {
    return `repositories[${repositoryGap}].number must be ${repositoryGap + 1}`;
  }

  const commitGap = commits.findIndex(
    (commit, index) => commit.number !== index + 1,
  );
  if (commitGap !== -1) {
    return `commits[${commitGap}].number must be ${commitGap + 1}`;
  }

  const repositoryNumbers = new Set(
    repositories.map((repository) => repository.number),
  );
  const orphan = commits.findIndex(
    (commit) => !repositoryNumbers.has(commit.repositoryNumber),
  );

  return orphan === -1
    ? null
    : `commits[${orphan}].repositoryNumber points at no repository`;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A missing scalar does not fail loudly downstream: it renders the word
// "undefined" into the prompt and every arm scores the same poisoned fixture.
// Only a missing array or nested object throws, so presence is checked here.
/**
 * Name the reason a value is not a usable evidence bundle, or null when it is.
 * Structural rather than a Zod mirror of a large hand-written type.
 */
export function readClaimEvidenceBundleDefect(value: unknown): string | null {
  const bundleDefect = readMissingKey(value, BUNDLE_KEYS, "bundle");
  if (bundleDefect !== null) return bundleDefect;

  const bundle = value as Record<string, unknown>;

  const windowDefect = readMissingKey(bundle.window, WINDOW_KEYS, "window");
  if (windowDefect !== null) return windowDefect;

  const coverageDefect = readMissingKey(
    bundle.coverage,
    COVERAGE_KEYS,
    "coverage",
  );
  if (coverageDefect !== null) return coverageDefect;

  const repositoryDefect = readArrayDefect(
    bundle.repositories,
    REPOSITORY_KEYS,
    "repositories",
  );
  if (repositoryDefect !== null) return repositoryDefect;

  const commitDefect = readArrayDefect(bundle.commits, COMMIT_KEYS, "commits");
  if (commitDefect !== null) return commitDefect;

  const factsDefect = readFactsDefect(bundle.facts);
  if (factsDefect !== null) return factsDefect;

  // The prompt renders no citables at all when there are no repositories, so a
  // bundle shaped like this offers commit numbers the model never sees.
  if (
    (bundle.repositories as unknown[]).length === 0 &&
    (bundle.commits as unknown[]).length > 0
  ) {
    return "commits are offered but no repository is, so the prompt renders neither";
  }

  return readOrdinalDefect(bundle);
}
