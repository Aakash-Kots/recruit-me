import { redactSecrets } from "@/lib/helpers/workbench/redact-secrets";
import { truncateToolOutput } from "@/lib/helpers/workbench/truncate-tool-output";
import type { TruncatedText } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A tool output is any JSON the tool returned; a non-string is stringified so it
// is always stored as text, then redacted and capped to the transcript budget.
/** Turn a tool's raw output into redacted, head-and-tail capped text. */
export function toToolOutput(raw: unknown): TruncatedText {
  if (raw === undefined || raw === null) return { text: "", omittedChars: 0 };
  const text = typeof raw === "string" ? raw : JSON.stringify(raw);
  return truncateToolOutput(redactSecrets(text));
}
