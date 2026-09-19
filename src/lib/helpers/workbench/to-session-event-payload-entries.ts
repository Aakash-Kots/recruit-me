import {
  AGENT_PROVIDER_LABELS,
  GIT_SHA_PATTERN,
} from "@/lib/constants/workbench";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import type { SessionEventPayload } from "@/lib/schemas";
import type { SessionEventPayloadEntry } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Every duration field is named `…Ms`, `ms`, or `ms…`, never as a bare count.
const DURATION_KEY_PATTERN = /^ms|Ms$/;

const SHORT_SHA_LENGTH = 7;

const ARRAY_PREVIEW_ITEMS = 3;

// A prompt may run to tens of thousands of characters; a table cell shows the start.
const TEXT_PREVIEW_MAX_CHARS = 500;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function formatPayloadValue(key: string, value: unknown): string {
  // The stored provider is an enum string; the log shows its human label.
  if (
    key === "provider" &&
    typeof value === "string" &&
    value in AGENT_PROVIDER_LABELS
  ) {
    return AGENT_PROVIDER_LABELS[value as AgentProviderKind];
  }
  if (typeof value === "number" && DURATION_KEY_PATTERN.test(key)) {
    return formatDurationMs(value);
  }
  if (typeof value === "string") {
    if (GIT_SHA_PATTERN.test(value)) return value.slice(0, SHORT_SHA_LENGTH);
    return value.length > TEXT_PREVIEW_MAX_CHARS
      ? `${value.slice(0, TEXT_PREVIEW_MAX_CHARS)}…`
      : value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return "0";
    const preview = value
      .slice(0, ARRAY_PREVIEW_ITEMS)
      .map((item: unknown) => formatPayloadValue("", item))
      .join(", ");
    return `${value.length} · ${preview}${value.length > ARRAY_PREVIEW_ITEMS ? ", …" : ""}`;
  }
  if (value !== null && typeof value === "object") return JSON.stringify(value);
  return String(value);
}

// Generic over every kind on purpose, so an event kind added later prints
// without anyone touching the log.
/** Flatten a session event's payload into the key and value lines the event log prints. */
export function toSessionEventPayloadEntries(
  payload: SessionEventPayload,
): SessionEventPayloadEntry[] {
  return Object.entries(payload).map(([key, value]: [string, unknown]) => ({
    key,
    value: formatPayloadValue(key, value),
  }));
}
