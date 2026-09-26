import { differenceInCalendarDays } from "date-fns";
import { CopilotHistoryBucket } from "@/lib/enums/copilot";
import type {
  CopilotThreadGroup,
  CopilotThreadSummary,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GroupCopilotThreadsByRecencyInput = {
  threads: CopilotThreadSummary[];
  now: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BUCKET_ORDER: readonly CopilotHistoryBucket[] = [
  CopilotHistoryBucket.Today,
  CopilotHistoryBucket.Yesterday,
  CopilotHistoryBucket.PreviousSevenDays,
  CopilotHistoryBucket.Older,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The bucket a thread's last activity falls in, by the viewer's local calendar day. */
function toBucket(lastMessageAt: Date, now: Date): CopilotHistoryBucket {
  const daysAgo = differenceInCalendarDays(now, lastMessageAt);
  if (daysAgo <= 0) return CopilotHistoryBucket.Today;
  if (daysAgo === 1) return CopilotHistoryBucket.Yesterday;
  if (daysAgo <= 7) return CopilotHistoryBucket.PreviousSevenDays;
  return CopilotHistoryBucket.Older;
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

/** Split newest-first History threads into recency buckets, dropping empty ones. */
export function groupCopilotThreadsByRecency({
  threads,
  now,
}: GroupCopilotThreadsByRecencyInput): CopilotThreadGroup[] {
  return BUCKET_ORDER.map((bucket) => ({
    bucket,
    threads: threads.filter(
      (thread) => toBucket(thread.lastMessageAt, now) === bucket,
    ),
  })).filter((group) => group.threads.length > 0);
}
