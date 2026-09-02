import { ChunkType } from "@/lib/enums/chunks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Narrowed by lookup rather than cast, so a pgEnum that gains a value surfaces
// as a miss instead of a string masquerading as the TS enum.
/** Read a stored chunk type back as the enum, or nothing when unrecognised. */
export function toChunkType(value: string): ChunkType | null {
  return Object.values(ChunkType).find((entry) => entry === value) ?? null;
}
