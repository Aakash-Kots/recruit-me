import { createHash } from "node:crypto";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToCacheKeyInput = {
  prefix: string;
  /** Everything a hit must agree on — model, dimension, rubric version. */
  parts: (string | number)[];
  value: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Hashed rather than stored raw: recruiter prose is free text and routinely names
// a person, so a readable key would turn Redis into an unmanaged log of who was
// searched for. Versioning parts live inside the digest so changing any of them
// produces a dead key space instead of stale hits.
/** Derive a namespaced cache key for one query under a given set of versions. */
export function toCacheKey(input: ToCacheKeyInput): string {
  const normalized = input.value.trim().toLowerCase().replace(/\s+/g, " ");
  const digest = createHash("sha256")
    .update([...input.parts, normalized].join(" "))
    .digest("hex");

  return `${input.prefix}:${digest}`;
}
