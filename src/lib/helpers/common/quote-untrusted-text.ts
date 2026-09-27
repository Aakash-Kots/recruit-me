import { escapeTagDelimiters } from "@/lib/helpers/common/escape-tag-delimiters";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// JSON-quoting escapes quotes and newlines, and angle brackets are escaped on top so
// untrusted text can never close the fence it sits in or start a line of its own.
/** Quote untrusted text as a one-line JSON string that cannot contain a markup tag. */
export function quoteUntrustedText(text: string): string {
  return escapeTagDelimiters(JSON.stringify(text));
}
