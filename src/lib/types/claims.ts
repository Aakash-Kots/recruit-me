import type {
  ClaimEvidenceMatchField,
  ClaimType,
  ClaimVerdict,
  ClaimVerdictSource,
  ClaimVerifiability,
} from "@/lib/enums/claims";
import type { GithubCommitExclusionReason } from "@/lib/enums/github";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/**
 * One experience prepared for extraction. `sourceText` is both what the model
 * is shown and what its quotes are checked against, so the two cannot diverge.
 */
export type ClaimExtractionExperience = {
  id: string;
  sourceText: string;
  assertedFrom: Date | null;
  assertedUntil: Date | null;
  isCurrent: boolean;
};

/** A model claim mapped onto its source experience, before it is written. */
export type ResolvedClaim = {
  /** The natural key: a re-parse re-deriving it keeps the row and its verdict. */
  contentHash: string;
  /** Null for claims read off the skills section rather than a specific role. */
  resumeExperienceId: string | null;
  claimType: ClaimType;
  verifiability: ClaimVerifiability;
  statement: string;
  subject: string;
  normalizedSubject: string;
  sourceQuote: string;
  assertedFrom: Date | null;
  assertedUntil: Date | null;
  isCurrent: boolean;
};

/** Claims to check, beside the text each one must have quoted from. */
export type ClaimGroundingInput = {
  claims: ResolvedClaim[];
  sourceTextByExperienceId: Record<string, string>;
  /**
   * What the model emitted, before claims naming an experience outside the batch
   * were dropped. The retention ratio is measured against this rather than
   * against `claims`, or a run that misattributed every one of them arrives with
   * nothing left to fail on and reads as a clean success.
   */
  emittedCount: number;
};

/** Claims whose quotes appear in their source, beside how many did not. */
export type ClaimGroundingOutcome = {
  claims: ResolvedClaim[];
  droppedCount: number;
};

// Minted once per pass and stamped on every claim it asserts, so the sweep at
// the end can delete what the resume no longer says without a second read.
/** One extraction pass, as every write in it identifies itself. */
export type ClaimExtractionGeneration = {
  extractionRunId: string;
};

/** How many claims one extraction step wrote, beside what it discarded. */
export type StoredClaimCounts = {
  claimCount: number;
  droppedCount: number;
};

/** One selected claim row, before its type is narrowed onto the enum. */
export type VerifiableClaimRow = Omit<VerifiableClaim, "claimType"> & {
  claimType: string;
};

/** The claims one verification run will adjudicate, beside what it left out. */
export type VerifiableClaimSelection = {
  claims: VerifiableClaim[];
  notVerifiableCount: number;
  /** Claims past the per-run cap, so a silent truncation cannot read as done. */
  cappedCount: number;
  /** False when nothing was ever synced, so every verdict would mean "we never looked". */
  hasSyncedEvidence: boolean;
};

/** One claim beside the evidence gathered for it. */
export type ClaimEvidenceResult = {
  claim: VerifiableClaim;
  evidence: ClaimEvidenceBundle;
};

/** One claim as the gatherers read it, before any evidence is attached. */
export type VerifiableClaim = {
  id: string;
  claimType: ClaimType;
  statement: string;
  subject: string;
  normalizedSubject: string;
  assertedFrom: Date | null;
  assertedUntil: Date | null;
  isCurrent: boolean;
};

// The corpus is held in memory and never serialized, so timestamps are epoch
// millis: JSON-safe anyway, and directly comparable without re-parsing a
// candidate's entire commit history once per claim.

/** One repository language, beside the key claim subjects normalize onto. */
export type GithubEvidenceLanguage = {
  language: string;
  normalizedLanguage: string;
  byteCount: number;
};

/** One repository as every gatherer reads it, already normalized. */
export type GithubEvidenceRepository = {
  id: string;
  ownerLogin: string;
  name: string;
  description: string | null;
  topics: string[];
  isArchived: boolean;
  isOwnedByCandidate: boolean;
  stargazerCount: number;
  primaryLanguage: string | null;
  /** Every author on the default branch, so never a candidate denominator. */
  totalCommitCount: number;
  candidateCommitCount: number;
  isCommitHistorySynced: boolean;
  isCommitHistoryTruncated: boolean;
  languages: GithubEvidenceLanguage[];
  /** Significant languages plus the primary one, normalized. */
  normalizedLanguages: string[];
  /** Name, description, and topic tokens, normalized. */
  normalizedTextTokens: string[];
};

/** A commit stripped to what range arithmetic needs. Message text is excluded. */
export type GithubEvidenceCommit = {
  id: string;
  githubRepositoryId: string;
  authoredAtMs: number;
  exclusionReason: GithubCommitExclusionReason | null;
};

/** One commit whose message named a domain term, read by the bounded scan. */
export type DomainCommitMatch = {
  id: string;
  githubRepositoryId: string;
  authoredAtMs: number;
  message: string;
};

/** One candidate's whole evidence base, loaded once per adjudication batch. */
export type GithubEvidenceCorpus = {
  login: string | null;
  hasSyncedAccount: boolean;
  /** Public, non-fork repositories: the only rows a verdict may cite. */
  repositories: GithubEvidenceRepository[];
  /** Commits in those repositories, ascending, including discounted rows. */
  commits: GithubEvidenceCommit[];
  coverage: GithubEvidenceCoverage;
};

// Private repositories are counted here and nowhere else. A verdict must rest on
// rows a disputing party can be shown, but a candidate whose work is entirely
// private must not read as a candidate with no work at all.
/** What the candidate's ingested GitHub corpus does and does not cover. */
export type GithubEvidenceCoverage = {
  hasGithubAccount: boolean;
  login: string | null;
  lastSyncedAtIso: string | null;
  repositoryCount: number;
  /** Public and non-fork, and therefore citable. */
  evidenceRepositoryCount: number;
  privateRepositoryCount: number;
  forkRepositoryCount: number;
  archivedRepositoryCount: number;
  commitSyncedRepositoryCount: number;
  /** Zero commits in these means never fetched, not inactive. */
  commitUnsyncedRepositoryCount: number;
  commitTruncatedRepositoryCount: number;
  repositoryListTruncated: boolean;
  syncedRepositoryLimit: number;
  perRepositoryCommitLimit: number;
  includedCommitCount: number;
  excludedCommitCount: number;
  excludedBulkImportCommitCount: number;
  excludedImplausibleCadenceCommitCount: number;
  earliestCommitAtIso: string | null;
  latestCommitAtIso: string | null;
};

/** The period a claim is checked against, after open ends are resolved. */
export type ClaimEvidenceWindow = {
  fromIso: string | null;
  untilIso: string | null;
  /** Both ends open, so in-range and out-of-range carry no meaning here. */
  isUnbounded: boolean;
  /** True when the end was filled in from `isCurrent` rather than the resume. */
  isOpenEnded: boolean;
  monthCount: number | null;
};

// `number` is what the model cites: an ordinal is checkable against a known
// range, where a UUID it transcribed one nibble wrong is still well formed and
// resolves to nothing.
/** One repository offered to the model as citable evidence. */
export type ClaimEvidenceRepository = {
  number: number;
  githubRepositoryId: string;
  nameWithOwner: string;
  description: string | null;
  topics: string[];
  primaryLanguage: string | null;
  stargazerCount: number;
  isOwnedByCandidate: boolean;
  isArchived: boolean;
  candidateCommitCount: number;
  totalCommitCount: number;
  isCommitHistorySynced: boolean;
  isCommitHistoryTruncated: boolean;
  commitsInRange: number;
  commitsOutOfRange: number;
};

/** One commit selected as a citable exemplar, before its message is read. */
export type ClaimEvidenceCommitRef = {
  number: number;
  githubCommitId: string;
  repositoryNumber: number;
  authoredAtIso: string;
  isInRange: boolean;
};

/** One commit offered to the model as a citable exemplar. */
export type ClaimEvidenceCommit = ClaimEvidenceCommitRef & {
  message: string;
};

// Both halves come from one summarizer, so a gatherer cannot return only the
// evidence that agrees with the claim. Without the out-of-range counts,
// `contradicted` would be unreachable and the system a rubber stamp.
/** One evidence slice split against the claimed period, in and out. */
export type ClaimEvidenceCommitCounts = {
  inRange: number;
  beforeRange: number;
  afterRange: number;
  excludedInRange: number;
  excludedOutOfRange: number;
  repositoryCountInRange: number;
  firstAtIso: string | null;
  lastAtIso: string | null;
  firstInRangeAtIso: string | null;
  lastInRangeAtIso: string | null;
  activeMonthsInRange: number;
};

/** The candidate's share of one repository's default-branch history. */
export type ClaimEvidenceAuthorshipShare = {
  repositoryNumber: number;
  candidateCommitCount: number;
  totalCommitCount: number;
  share: number;
  /** False when the history is capped or the total is zero. */
  isReliable: boolean;
};

/** How often one domain term appears, and across how much of the history. */
export type ClaimEvidenceTermFrequency = {
  term: string;
  commitCount: number;
  repositoryCount: number;
  firstAtIso: string | null;
  lastAtIso: string | null;
};

/** Commits authored in one UTC month, and how many repositories they touched. */
export type ClaimEvidenceMonthlyActivity = {
  /** `2023-04`, always UTC. */
  monthKey: string;
  commitCount: number;
  repositoryCount: number;
};

// Counts are attributed by repository language measured at HEAD, never per
// commit: no per-commit file data is ingested. A repository that changed
// language mid-period reports all of its commits under the current one.
/** Facts bearing on a claim about using a technology. */
export type TechnologyEvidenceFacts = {
  claimType: ClaimType.Technology;
  /** The raw GitHub language names that normalized onto the subject. */
  matchedLanguageNames: string[];
  languageByteCount: number;
  languageRepositoryCount: number;
  primaryLanguageRepositoryCount: number;
  /** Repositories naming the subject in text but not in their languages. */
  textualMentionRepositoryNumbers: number[];
  commits: ClaimEvidenceCommitCounts;
};

/** Facts bearing on a claim about owning or authoring something. */
export type OwnershipEvidenceFacts = {
  claimType: ClaimType.Ownership;
  matchedRepositoryNumbers: number[];
  ownedRepositoryCount: number;
  contributedRepositoryCount: number;
  maxStargazerCount: number;
  soloAuthoredRepositoryCount: number;
  majorityAuthoredRepositoryCount: number;
  authorshipShares: ClaimEvidenceAuthorshipShare[];
  commits: ClaimEvidenceCommitCounts;
};

/** Facts bearing on a claim about working in a problem domain. */
export type DomainEvidenceFacts = {
  claimType: ClaimType.Domain;
  terms: string[];
  matchedRepositoryNumbers: number[];
  matchedFields: ClaimEvidenceMatchField[];
  /** The undercutting count: repositories touching none of the terms. */
  unmatchedRepositoryCount: number;
  termFrequencies: ClaimEvidenceTermFrequency[];
  matchedCommitCount: number;
  isCommitMessageScanTruncated: boolean;
  commits: ClaimEvidenceCommitCounts;
};

/** Facts bearing on a claim about a role or a level of seniority. */
export type RoleSeniorityEvidenceFacts = {
  claimType: ClaimType.RoleSeniority;
  commits: ClaimEvidenceCommitCounts;
  monthlyActivity: ClaimEvidenceMonthlyActivity[];
  medianCommitsPerActiveMonth: number;
  ownedRepositoryCountInRange: number;
  externalRepositoryCountInRange: number;
  externalOwnerLogins: string[];
  distinctLanguagesInRange: string[];
};

/** The per-claim-type half of a bundle, discriminated on the claim type. */
export type ClaimEvidenceFacts =
  | TechnologyEvidenceFacts
  | OwnershipEvidenceFacts
  | DomainEvidenceFacts
  | RoleSeniorityEvidenceFacts;

// Every timestamp is an ISO string and no property is optional: this crosses no
// step boundary but it is stored as jsonb and read back through a cast, so a
// Date would round-trip into a string, and a missing key would be ambiguous
// where a zero is a measurement.
/** Everything the adjudicating model is handed, and exactly what is snapshotted. */
export type ClaimEvidenceBundle = {
  profileClaimId: string;
  statement: string;
  subject: string;
  normalizedSubject: string;
  window: ClaimEvidenceWindow;
  coverage: GithubEvidenceCoverage;
  repositories: ClaimEvidenceRepository[];
  commits: ClaimEvidenceCommit[];
  /** Repositories past the render cap, so the list never silently truncates. */
  omittedRepositoryCount: number;
  facts: ClaimEvidenceFacts;
  evidenceVersion: number;
  gatheredAtIso: string;
};

// Commit messages are the largest thing in the pipeline and are deliberately
// absent from the corpus, so a bundle is built without them and the handful of
// selected exemplars are read afterwards.
/** A bundle before its exemplar commit messages are attached. */
export type ClaimEvidenceBundleDraft = Omit<ClaimEvidenceBundle, "commits"> & {
  commits: ClaimEvidenceCommitRef[];
};

/** The claim period as epoch millis, parsed once per pass over a history. */
export type ClaimWindowBounds = {
  fromMs: number | null;
  untilMs: number | null;
  isUnbounded: boolean;
};

/** The numbered rows a verdict on one claim is allowed to cite. */
export type ClaimEvidenceCitables = {
  repositories: ClaimEvidenceRepository[];
  commits: ClaimEvidenceCommitRef[];
  /** Repositories past the render cap, so the list never silently truncates. */
  omittedRepositoryCount: number;
};

/** What one gatherer selects and computes for a single claim. */
export type ClaimEvidenceSelection = ClaimEvidenceCitables & {
  facts: ClaimEvidenceFacts;
};

/** Everything a gatherer reads to judge one claim's evidence. */
export type ClaimEvidenceGatherInput = {
  claim: VerifiableClaim;
  corpus: GithubEvidenceCorpus;
  window: ClaimEvidenceWindow;
  domainMatches: DomainCommitMatch[];
};

// These mirror columns rather than reusing Drizzle row types: src/lib/ must not
// import schema.ts, and the corpus assembly stays unit-testable without a
// database.

/** The `github_repository` columns the corpus is assembled from. */
export type GithubEvidenceRepositoryRow = {
  id: string;
  ownerLogin: string;
  name: string;
  description: string | null;
  topics: string[];
  isFork: boolean;
  isPrivate: boolean;
  isArchived: boolean;
  stargazerCount: number;
  primaryLanguage: string | null;
  commitsSyncedThroughAt: Date | null;
  commitHistoryTruncated: boolean;
  totalCommitCount: number;
  candidateCommitCount: number;
};

/** The `github_repository_language` columns the corpus is assembled from. */
export type GithubEvidenceLanguageRow = {
  githubRepositoryId: string;
  language: string;
  byteCount: number;
};

/** The `github_commit` columns the corpus is assembled from. */
export type GithubEvidenceCommitRow = {
  id: string;
  githubRepositoryId: string;
  authoredAt: Date;
  exclusionReason: GithubCommitExclusionReason | null;
};

/** Everything read from the database before a corpus is assembled. */
export type GithubEvidenceSource = {
  hasSyncedAccount: boolean;
  login: string | null;
  lastSyncedAt: Date | null;
  repositoryListTruncated: boolean;
  repositories: GithubEvidenceRepositoryRow[];
  languages: GithubEvidenceLanguageRow[];
  commits: GithubEvidenceCommitRow[];
};

/** One claim and its gathered evidence, as the adjudication prompt renders them. */
export type ClaimAdjudicationSource = {
  claim: VerifiableClaim;
  evidence: ClaimEvidenceBundle;
};

/** Citations mapped back to rows, beside how many pointed at nothing. */
export type ResolvedClaimCitations = {
  repositoryIds: string[];
  commitIds: string[];
  droppedRefCount: number;
};

/** The verdicts a decision model may reach alone, since neither carries a citation. */
export type ClaimTriageSettleableVerdict =
  | ClaimVerdict.Unsupported
  | ClaimVerdict.NotVerifiable;

/** A verdict the pre-screen settled, at the probability it was picked with. */
export type ClaimTriageSettlement = {
  verdict: ClaimTriageSettleableVerdict;
  probability: number;
};

/** One adjudicated verdict, ready to write. */
export type AdjudicatedVerdict = {
  profileClaimId: string;
  verdict: ClaimVerdict;
  confidence: number;
  rationale: string;
  evidenceSnapshot: ClaimEvidenceBundle;
  citedRepositoryIds: string[];
  citedCommitIds: string[];
  evidenceVersion: number;
  /** How the verdict was reached, since not every one costs a completion. */
  verdictSource: ClaimVerdictSource;
  /** Null when a rule decided it and no model was asked. */
  modelId: string | null;
  providerSlug: string | null;
};

// Carries the serving model and provider because the point of the queue is to
// measure a false-positive rate, and under dynamic routing that rate is a
// property of whoever served the call rather than of the slug requested.
/** One contradicted verdict, as the hand review reads it. */
export type ContradictedVerdictReview = {
  claimEvidenceId: string;
  profileClaimId: string;
  candidateProfileId: string;
  candidateName: string;
  claimType: ClaimType;
  statement: string;
  subject: string;
  confidence: number;
  rationale: string;
  adjudicatedAt: Date;
  modelId: string | null;
  providerSlug: string | null;
  citedRepositories: ClaimVerdictCitation[];
  citedCommitCount: number;
};

/** One repository a verdict rested on, as the dashboard renders it. */
export type ClaimVerdictCitation = {
  githubRepositoryId: string;
  nameWithOwner: string;
};

/** One adjudicated claim as the dashboard renders it. */
export type ClaimVerdictItem = {
  profileClaimId: string;
  claimType: ClaimType;
  statement: string;
  subject: string;
  verdict: ClaimVerdict;
  confidence: number;
  rationale: string;
  adjudicatedAt: Date;
  citedRepositories: ClaimVerdictCitation[];
  citedCommitCount: number;
};

/** A candidate's verification progress and verdicts, as the dashboard reads it. */
export type ClaimVerdictsView = {
  totalClaimCount: number;
  verifiableClaimCount: number;
  notVerifiableCount: number;
  adjudicatedCount: number;
  /** Verifiable claims with no verdict yet: a run in flight, or not started. */
  pendingCount: number;
  verdictCounts: Record<ClaimVerdict, number>;
  items: ClaimVerdictItem[];
  /** Verdicts past the display cap, so the list never silently truncates. */
  hiddenCount: number;
};
