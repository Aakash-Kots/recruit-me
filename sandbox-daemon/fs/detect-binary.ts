import { WORKBENCH_BINARY_SNIFF_BYTES } from "@/lib/constants/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The same cheap heuristic git uses: a NUL in the head bytes means the file is
// not editable text, so the editor and diff view show a placeholder instead.
/** Whether the head bytes of a file hold a NUL, marking it binary. */
export function hasNulByte(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, WORKBENCH_BINARY_SNIFF_BYTES);
  for (let index = 0; index < limit; index += 1) {
    if (bytes[index] === 0) return true;
  }
  return false;
}
