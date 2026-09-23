import { CandidatesFilterKey } from "@/lib/enums/candidates";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** Qualifier keys the tracked candidates filter box parses, in the order they are written back out. */
export const CANDIDATES_FILTER_KEYS: readonly CandidatesFilterKey[] =
  Object.values(CandidatesFilterKey);
