import {
  BAKEOFF_ACTUAL_COST_ABORT_MULTIPLE,
  BAKEOFF_CHARACTERS_PER_TOKEN,
  BAKEOFF_CITATION_SHOTGUN_SHARE,
  BAKEOFF_CITATION_VALIDITY_MIN_RATE,
  BAKEOFF_ESTIMATED_COMPLETION_TOKENS,
  BAKEOFF_FALSE_CONTRADICTED_MAX_RATE,
  BAKEOFF_FIXTURE_COUNT_TARGET,
  BAKEOFF_MAX_ESTIMATED_COST_USD,
  BAKEOFF_RATIONALE_MIN_TOKEN_LENGTH,
} from "@/lib/constants/bakeoff";
import { EVAL_RUNS_DIRECTORY } from "@/lib/constants/eval";
import { MODEL_CLAIM_ADJUDICATION } from "@/lib/constants/models";
import { STRUCTURED_COMPLETION_MAX_ATTEMPTS } from "@/lib/constants/openrouter";
import {
  CLAIM_ADJUDICATION_MAX_REPOSITORIES,
  CLAIM_ADJUDICATION_MESSAGE_CHAR_LIMIT,
  CLAIM_EVIDENCE_MAX_OUT_OF_RANGE_SAMPLE_COMMITS,
  CLAIM_EVIDENCE_MAX_SAMPLE_COMMITS,
  CLAIM_EVIDENCE_VERSION,
} from "@/lib/constants/verification";
import type {
  BakeoffConstantsSnapshot,
  BakeoffRunRecord,
} from "@/lib/types/bakeoff";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Pinned by importing each constant rather than restating its value, so a run
// file cannot describe a configuration that never ran. The four render caps
// matter more than they look: they decide prompt size, so a run taken at a
// different cap is not comparable to one taken before it.
/** Every tunable the bake-off read, as the run that read them saw them. */
export function buildBakeoffConstantsSnapshot(): BakeoffConstantsSnapshot {
  return {
    MODEL_CLAIM_ADJUDICATION,
    CLAIM_EVIDENCE_VERSION,
    STRUCTURED_COMPLETION_MAX_ATTEMPTS,
    CLAIM_ADJUDICATION_MAX_REPOSITORIES,
    CLAIM_EVIDENCE_MAX_SAMPLE_COMMITS,
    CLAIM_EVIDENCE_MAX_OUT_OF_RANGE_SAMPLE_COMMITS,
    CLAIM_ADJUDICATION_MESSAGE_CHAR_LIMIT,
    BAKEOFF_FIXTURE_COUNT_TARGET,
    BAKEOFF_CITATION_VALIDITY_MIN_RATE,
    BAKEOFF_CITATION_SHOTGUN_SHARE,
    BAKEOFF_FALSE_CONTRADICTED_MAX_RATE,
    BAKEOFF_CHARACTERS_PER_TOKEN,
    BAKEOFF_ESTIMATED_COMPLETION_TOKENS,
    BAKEOFF_MAX_ESTIMATED_COST_USD,
    BAKEOFF_ACTUAL_COST_ABORT_MULTIPLE,
    BAKEOFF_RATIONALE_MIN_TOKEN_LENGTH,
  };
}

// /////////////////////////////////////////////
/* Writer */
// /////////////////////////////////////////////

// Prefixed rather than named run-*.json like the golden-set records: they share
// a directory, and eval:diff reading a bake-off as a golden run would compare
// two things that measure nothing in common.
/** Persist one bake-off and return the path it was written to. */
export async function writeBakeoffRun(
  record: BakeoffRunRecord,
): Promise<string> {
  const stamp = record.startedAt.replace(/[:.]/g, "-");
  const path = `${EVAL_RUNS_DIRECTORY}/bakeoff-${stamp}.json`;

  await Bun.write(path, `${JSON.stringify(record, null, 2)}\n`);

  return path;
}
