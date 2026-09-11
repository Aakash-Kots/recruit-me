import {
  WORKBENCH_REDACTED_SECRET,
  WORKBENCH_SECRET_PATTERNS,
} from "@/lib/constants/workbench";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Replace every credential-shaped substring of recorded text with a marker. */
export function redactSecrets(text: string): string {
  return WORKBENCH_SECRET_PATTERNS.reduce(
    (redacted, pattern) => redacted.replace(pattern, WORKBENCH_REDACTED_SECRET),
    text,
  );
}
