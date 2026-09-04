import { RESUME_INDEXED_BLOCK_KINDS } from "@/lib/constants/resume-revision";
import type { ResumeBlockAnchor } from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/**
 * The one spelling of a block's address, so the analysis prompt, the DOM node,
 * and the highlight resolver can never disagree about what "#2" refers to.
 */
export function toResumeBlockId(anchor: ResumeBlockAnchor): string {
  if (!RESUME_INDEXED_BLOCK_KINDS.includes(anchor.kind)) return anchor.kind;
  return `${anchor.kind}#${anchor.entryIndex + 1}`;
}
