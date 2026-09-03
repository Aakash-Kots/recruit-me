import type { ChunkType } from "@/lib/enums/chunks";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** A chunk assembled from a source row, before it is written or embedded. */
export type BuiltChunk = {
  chunkType: ChunkType;
  /** The source row's id; scoped by chunkType, since sources span tables. */
  sourceId: string;
  content: string;
  occurredAt: Date | null;
  languages: string[];
};

/** A date range as chunk text renders it, whichever row it was read off. */
export type ChunkPeriod = {
  startedOn: Date | null;
  endedOn: Date | null;
  isCurrent: boolean;
};

/** One role from the active resume, with the skills available to match against it. */
export type ResumeExperienceChunkSource = {
  id: string;
  title: string;
  companyName: string;
  startedOn: Date | null;
  endedOn: Date | null;
  isCurrent: boolean;
  description: string | null;
};

/** One role plus the context needed to date and tag its chunk. */
export type ResumeExperienceChunkInput = {
  experience: ResumeExperienceChunkSource;
  normalizedSkillNames: string[];
  /** Passed in rather than read, so one rebuild dates every ongoing role alike. */
  now: Date;
};

/** One claim as chunking reads it; the statement is the text, the rest is context. */
export type ClaimChunkSource = {
  id: string;
  /** Null for a skills-section claim, which chunking drops. */
  resumeExperienceId: string | null;
  statement: string;
  subject: string;
  assertedUntil: Date | null;
  isCurrent: boolean;
};

/** The role fields a claim chunk borrows, plus the order that breaks its ties. */
export type ClaimChunkExperience = {
  id: string;
  title: string;
  companyName: string;
  startedOn: Date | null;
  endedOn: Date | null;
  isCurrent: boolean;
  displayOrder: number;
};

// Paired at selection time rather than looked up again by the builder, which
// would have to handle an absent experience selection has already ruled out.
/** One claim resolved against the role it was decomposed from. */
export type ClaimChunkPair = {
  claim: ClaimChunkSource;
  experience: ClaimChunkExperience;
};

/** Every claim and role chunking has to choose between. */
export type ClaimChunkSelectionInput = {
  claims: ClaimChunkSource[];
  experiences: ClaimChunkExperience[];
};

/** The claims that earned a chunk, and how many the cap turned away. */
export type ClaimChunkSelection = {
  selected: ClaimChunkPair[];
  cappedCount: number;
};

/** One claim plus the context needed to date and tag its chunk. */
export type ClaimStatementChunkInput = {
  pair: ClaimChunkPair;
  normalizedSkillNames: string[];
  /** Passed in rather than read, so one rebuild dates every ongoing role alike. */
  now: Date;
};

/** Everything the profile-level resume chunk is composed from. */
export type ResumeSummaryChunkSource = {
  resumeId: string;
  skillNames: string[];
  normalizedSkillNames: string[];
  roles: { title: string; companyName: string }[];
  education: {
    institution: string;
    credential: string | null;
    fieldOfStudy: string | null;
  }[];
};

/** One repository and its language mix, as the repo chunk builder needs them. */
export type RepositoryChunkSource = {
  id: string;
  ownerLogin: string;
  name: string;
  description: string | null;
  topics: string[];
  primaryLanguage: string | null;
  languages: { language: string; byteCount: number }[];
  pushedAt: Date | null;
  candidateCommitCount: number;
};

/** A repository's language mix, as the significance filter reads it. */
export type RepositoryLanguageMix = {
  primaryLanguage: string | null;
  languages: { language: string; byteCount: number }[];
};

/** Identifies one repository-and-quarter cluster across a step boundary. */
export type CommitClusterKey = {
  githubRepositoryId: string;
  /** Calendar quarter as `2023-Q1`, always UTC. */
  windowKey: string;
};

/** A commit as cluster grouping reads it, before any message text is fetched. */
export type CommitClusterCandidate = {
  id: string;
  githubRepositoryId: string;
  authoredAt: Date;
};

/** One commit's message, truncated to exactly what the call and the hash see. */
export type CommitClusterMessage = {
  sha: string;
  message: string;
};

/** One repository quarter that cleared the size floor. */
export type CommitCluster = {
  githubRepositoryId: string;
  windowKey: string;
  /** Every qualifying commit in the window, including those past the prompt cap. */
  commitCount: number;
  latestAuthoredAt: Date;
  /** The commits the summary is actually written from. */
  selectedCommitIds: string[];
};

/** Clusters found in a commit set, with the windows too small to keep counted. */
export type CommitClusterGrouping = {
  clusters: CommitCluster[];
  undersizedCount: number;
};

/** A cluster with the repository facts and message text both stages need. */
export type CommitClusterSource = CommitCluster & {
  ownerLogin: string;
  name: string;
  languages: string[];
  messages: CommitClusterMessage[];
};

// Shared by the prompt and the fingerprint on purpose: the hash then covers
// exactly what the model was shown, and neither can drift from the other.
/** Everything a cluster summary is written from. */
export type CommitClusterPromptSource = {
  ownerLogin: string;
  name: string;
  windowKey: string;
  commitCount: number;
  languages: string[];
  messages: CommitClusterMessage[];
};

/** One cluster and its synthesized prose, as the chunk builder needs them. */
export type CommitClusterChunkSource = {
  githubRepositoryId: string;
  ownerLogin: string;
  name: string;
  windowKey: string;
  commitCount: number;
  latestAuthoredAt: Date;
  languages: string[];
  summary: string;
};

/** Which clusters need a summary call, and what every cap discarded getting there. */
export type CommitClusterPlan = {
  pending: CommitClusterKey[];
  keptCount: number;
  skippedCount: number;
  prunedCount: number;
  undersizedCount: number;
  cappedCount: number;
};

/** Whether one cluster's summary was written or degraded away. */
export type CommitClusterSummaryCounts = {
  writtenCount: number;
  failedCount: number;
};

/** How many chunks a rebuild wrote and removed, per the workflow's step output. */
export type ChunkRebuildCounts = {
  writtenCount: number;
  prunedCount: number;
  /** Claims the per-profile cap turned away, so slot pressure is visible in a run. */
  cappedCount: number;
};

/** A chunk's text, read back by id when it is time to embed it. */
export type ChunkContent = {
  id: string;
  content: string;
};

/** A computed vector paired with the chunk it belongs to. */
export type ChunkEmbedding = {
  chunkId: string;
  embedding: number[];
};
