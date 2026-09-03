import { CHUNK_EMBEDDING_VERSION } from "@/lib/constants/chunks";
import { EVAL_RUNS_DIRECTORY } from "@/lib/constants/eval";
import { MODEL_QUERY_UNDERSTANDING } from "@/lib/constants/models";
import {
  SEARCH_CANDIDATE_LIMIT,
  SEARCH_CHUNK_CANDIDATE_LIMIT,
  SEARCH_EVIDENCE_FAMILY_BONUS,
  SEARCH_EVIDENCE_FAMILY_BONUS_MAX_FAMILIES,
  SEARCH_CLAIM_RELEVANCE_MIN_SCORE,
  SEARCH_CONTRADICTION_PENALTY_CAP,
  SEARCH_CONTRADICTION_PENALTY_PER_CLAIM,
  SEARCH_DEPTH_QUARTERS_PER_REPOSITORY_CAP,
  SEARCH_DEPTH_TARGET_QUARTERS,
  SEARCH_EVIDENCE_SATURATION_CLAIMS,
  SEARCH_HNSW_EF_SEARCH,
  SEARCH_HNSW_ITERATIVE_SCAN_MODE,
  SEARCH_MATCHED_CHUNKS_PER_CANDIDATE,
  SEARCH_QUERY_UNDERSTANDING_PROMPT_VERSION,
  SEARCH_RECENCY_HALF_LIFE_DAYS,
  SEARCH_RERANK_TOP_K,
  SEARCH_RRF_K,
  SEARCH_WEIGHT_DEPTH,
  SEARCH_WEIGHT_EVIDENCE,
  SEARCH_WEIGHT_RECENCY,
  SEARCH_WEIGHT_RELEVANCE,
  VOYAGE_RERANK_MODEL,
} from "@/lib/constants/search";
import type { EvalConstantsSnapshot, EvalRunRecord } from "@/lib/types/eval";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Pinned by importing each constant rather than by restating its value, so a run
// file cannot describe a configuration that never ran. This is also what lets
// eval:diff name the knob that moved.
/** Every tunable the pipeline read, as the run that read them saw them. */
export function buildConstantsSnapshot(): EvalConstantsSnapshot {
  return {
    CHUNK_EMBEDDING_VERSION,
    MODEL_QUERY_UNDERSTANDING,
    SEARCH_QUERY_UNDERSTANDING_PROMPT_VERSION,
    SEARCH_RRF_K,
    SEARCH_CHUNK_CANDIDATE_LIMIT,
    SEARCH_CANDIDATE_LIMIT,
    SEARCH_MATCHED_CHUNKS_PER_CANDIDATE,
    SEARCH_HNSW_EF_SEARCH,
    SEARCH_HNSW_ITERATIVE_SCAN_MODE,
    SEARCH_EVIDENCE_FAMILY_BONUS,
    SEARCH_EVIDENCE_FAMILY_BONUS_MAX_FAMILIES,
    VOYAGE_RERANK_MODEL,
    SEARCH_RERANK_TOP_K,
    SEARCH_WEIGHT_RELEVANCE,
    SEARCH_WEIGHT_EVIDENCE,
    SEARCH_WEIGHT_RECENCY,
    SEARCH_WEIGHT_DEPTH,
    SEARCH_EVIDENCE_SATURATION_CLAIMS,
    SEARCH_CONTRADICTION_PENALTY_PER_CLAIM,
    SEARCH_CONTRADICTION_PENALTY_CAP,
    SEARCH_RECENCY_HALF_LIFE_DAYS,
    SEARCH_DEPTH_TARGET_QUARTERS,
    SEARCH_DEPTH_QUARTERS_PER_REPOSITORY_CAP,
    SEARCH_CLAIM_RELEVANCE_MIN_SCORE,
  };
}

// /////////////////////////////////////////////
/* Writer */
// /////////////////////////////////////////////

/** Persist one run and return the path it was written to. */
export async function writeEvalRun(record: EvalRunRecord): Promise<string> {
  // Colons are legal on this filesystem but make the path awkward to pass to
  // eval:diff without quoting, which is the only thing these files are for.
  const stamp = record.startedAt.replace(/[:.]/g, "-");
  const path = `${EVAL_RUNS_DIRECTORY}/run-${stamp}.json`;

  await Bun.write(path, `${JSON.stringify(record, null, 2)}\n`);

  return path;
}
