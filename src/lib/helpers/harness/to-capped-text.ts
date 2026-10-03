import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import type { ToCappedTextInput } from "@/lib/types/harness";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Well-formed after the cut, since a slice can split a surrogate pair and both
// the event schema and Postgres jsonb reject a lone one.
/** Redact a string and cap it to a character budget, keeping it well-formed. */
export function toCappedText({ value, maxChars }: ToCappedTextInput): string {
  return redactSecrets(value).slice(0, maxChars).toWellFormed();
}
