import { WORKBENCH_PROMPT_TEXT_MAX_CHARS } from "@/lib/constants/workbench";
import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import type { StoredPromptText } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// pair-prompts-to-transcript matches a prompt_submitted event to its user_prompt
// transcript row by text equality; redacting and truncating once here lets ingest
// write the one identical string to both, where the event caps text but the
// transcript does not.
/** The single redacted, capped string a pushed prompt stores in both its rows. */
export function toStoredPromptText(rawText: string): StoredPromptText {
  const redacted = redactSecrets(rawText);
  const text = redacted.slice(0, WORKBENCH_PROMPT_TEXT_MAX_CHARS);
  return { text, textTruncated: text.length < redacted.length };
}
