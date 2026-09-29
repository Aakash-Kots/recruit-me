import { AgenticCondensedRecordKind } from "@/lib/enums/agentic-profile";
import type { CondensedRecord } from "@/lib/schemas";
import type { CondensedRecordsSummary } from "@/lib/types/agentic-profile";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toEventTime(ts: string | null): number | null {
  if (ts === null) return null;
  const time = Date.parse(ts);
  return Number.isNaN(time) ? null : time;
}

// No token sums, so usage repeating per block line needs no messageId dedupe here.
/** What one condensed range adds to its session row: record, prompt and tool-call counts, the latest version and model, and its event span. */
export function summarizeCondensedRecords(
  records: readonly CondensedRecord[],
): CondensedRecordsSummary {
  const eventTimes = records
    .map((record) => toEventTime(record.ts))
    .filter((time) => time !== null);
  const versions = records.flatMap((record) =>
    record.kind === AgenticCondensedRecordKind.SessionMeta && record.version !== null
      ? [record.version]
      : [],
  );
  const models = records.flatMap((record) =>
    record.kind === AgenticCondensedRecordKind.Usage && record.model !== null
      ? [record.model]
      : [],
  );

  // Reduced rather than spread: a range can hold more records than a call's argument limit.
  return {
    recordCount: records.length,
    promptCount: records.filter(
      (record) => record.kind === AgenticCondensedRecordKind.UserPrompt,
    ).length,
    toolUseCount: records.filter(
      (record) => record.kind === AgenticCondensedRecordKind.ToolUse,
    ).length,
    claudeVersion: versions.at(-1) ?? null,
    model: models.at(-1) ?? null,
    firstEventAt:
      eventTimes.length === 0
        ? null
        : new Date(eventTimes.reduce((earliest, time) => Math.min(earliest, time))),
    lastEventAt:
      eventTimes.length === 0
        ? null
        : new Date(eventTimes.reduce((latest, time) => Math.max(latest, time))),
  };
}
