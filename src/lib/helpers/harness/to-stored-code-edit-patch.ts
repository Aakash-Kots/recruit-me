import { FILE_HEADERS_ONLY, formatPatch, type StructuredPatch } from "diff";
import { HARNESS_CODE_EDIT_PATCH_MAX_CHARS } from "@/lib/constants/harness";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import type { StoredCodeEditPatch } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Redacted before the cap so a secret is never split past the redaction pattern,
// and cut at a line boundary so the stored prefix is still a readable diff.
/** Format one file's diff as the redacted, capped patch an edit-ledger row stores. */
export function toStoredCodeEditPatch(
  diff: StructuredPatch | null,
): StoredCodeEditPatch {
  if (!diff || diff.hunks.length === 0) return { patch: "", truncated: false };
  const redacted = redactSecrets(formatPatch(diff, FILE_HEADERS_ONLY));
  if (redacted.length <= HARNESS_CODE_EDIT_PATCH_MAX_CHARS) {
    return { patch: redacted, truncated: false };
  }
  const lastNewline = redacted.lastIndexOf("\n", HARNESS_CODE_EDIT_PATCH_MAX_CHARS - 1);
  const end = lastNewline === -1 ? HARNESS_CODE_EDIT_PATCH_MAX_CHARS : lastNewline + 1;
  return { patch: redacted.slice(0, end).toWellFormed(), truncated: true };
}
