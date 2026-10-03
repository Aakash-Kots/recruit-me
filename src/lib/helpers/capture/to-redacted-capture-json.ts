import { toCappedText } from "@/lib/helpers/harness/to-capped-text";
import type { CaptureJson } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToRedactedCaptureJsonInput = {
  value: unknown;
  /** The longest any one string may be after redaction. */
  maxChars: number;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Every string, keys included, is redacted and made well-formed, since one lone
// surrogate makes Postgres reject the whole jsonb insert. Non-JSON values become null.
/** A provider's raw JSON with every string redacted and capped, safe to store. */
export function toRedactedCaptureJson({
  value,
  maxChars,
}: ToRedactedCaptureJsonInput): CaptureJson {
  if (typeof value === "string") return toCappedText({ value, maxChars });
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean" || value === null) return value;
  if (Array.isArray(value)) {
    return value.map((item) =>
      toRedactedCaptureJson({ value: item, maxChars }),
    );
  }
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        toCappedText({ value: key, maxChars }),
        toRedactedCaptureJson({ value: item, maxChars }),
      ]),
    );
  }
  return null;
}
