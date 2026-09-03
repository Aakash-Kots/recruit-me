import { formatChunkMonth } from "@/lib/helpers/chunks/format-chunk-month";
import type { ChunkPeriod } from "@/lib/types/chunks";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// An explicit end date wins over isCurrent: a resume saying "2020 – 2022" while
// the flag says ongoing is a parse artefact, and "Present" would be a lie.
/** Render a date range as "Jan 2022 – Mar 2024", or null when it has no ends. */
export function formatChunkPeriod(period: ChunkPeriod): string | null {
  const start = period.startedOn ? formatChunkMonth(period.startedOn) : null;
  const end = period.endedOn
    ? formatChunkMonth(period.endedOn)
    : period.isCurrent
      ? "Present"
      : null;

  if (start && end) return `${start} – ${end}`;
  return start ?? end;
}
