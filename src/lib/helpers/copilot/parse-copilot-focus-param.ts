import {
  COPILOT_FOCUS_MAX_REFS,
  COPILOT_FOCUS_PARAM_PREFIX,
} from "@/lib/constants/copilot";
import { CopilotEntityKind } from "@/lib/enums/copilot";
import { copilotEntityRefSchema, type CopilotEntityRef } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const KIND_BY_PREFIX = new Map<string, CopilotEntityKind>(
  Object.values(CopilotEntityKind).map((kind) => [
    COPILOT_FOCUS_PARAM_PREFIX[kind],
    kind,
  ]),
);

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// The deep link and an answer's entity links share this grammar, so a code the
// copilot writes means exactly what the same code means in a URL.
/** Parse one `A:<id>` code, or null when its prefix or id is malformed. */
export function parseCopilotEntityCode(code: string): CopilotEntityRef | null {
  const separator = code.indexOf(":");
  if (separator === -1) return null;
  const kind = KIND_BY_PREFIX.get(code.slice(0, separator));
  if (kind === undefined) return null;
  const parsed = copilotEntityRefSchema.safeParse({
    kind,
    id: code.slice(separator + 1).trim(),
  });
  return parsed.success ? parsed.data : null;
}

// A deep link is user-editable, so bad entries are dropped rather than failing the
// page; whether each id belongs to the workspace is the server's check, not this one.
/** Parse a `?focus=A:<id>,P:<id>` value into unique refs, capped at the pin limit. */
export function parseCopilotFocusParam(
  value: string | string[] | undefined,
): CopilotEntityRef[] {
  const raw = Array.isArray(value) ? value.join(",") : (value ?? "");
  const refs = raw
    .split(",")
    .map((entry) => parseCopilotEntityCode(entry.trim()))
    .filter((ref): ref is CopilotEntityRef => ref !== null);
  const unique = refs.filter(
    (ref, index) =>
      refs.findIndex((other) => other.kind === ref.kind && other.id === ref.id) ===
      index,
  );
  return unique.slice(0, COPILOT_FOCUS_MAX_REFS);
}
