import type {
  AccumulatedToolCall,
  ToolCallDeltaFragment,
} from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// OpenAI streams tool calls as indexed fragments across chunks: the first fragment
// at an index carries the id and name, later ones append argument text. Folding by
// index reassembles each call; a fragment with a new index opens a new call.
/** Merge one chunk's tool-call fragments into the calls accumulated so far. */
export function accumulateToolCallDeltas(
  current: readonly AccumulatedToolCall[],
  fragments: readonly ToolCallDeltaFragment[] | undefined,
): AccumulatedToolCall[] {
  if (fragments === undefined) return [...current];

  return fragments.reduce<AccumulatedToolCall[]>(
    (accumulated, fragment) => {
      const existing = accumulated[fragment.index];
      const merged: AccumulatedToolCall = {
        id: fragment.id ?? existing?.id ?? "",
        name: fragment.function?.name ?? existing?.name ?? "",
        arguments:
          (existing?.arguments ?? "") + (fragment.function?.arguments ?? ""),
      };
      const next = [...accumulated];
      next[fragment.index] = merged;
      return next;
    },
    [...current],
  );
}
