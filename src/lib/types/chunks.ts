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

/** How many chunks a rebuild wrote and removed, per the workflow's step output. */
export type ChunkRebuildCounts = {
  writtenCount: number;
  prunedCount: number;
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
