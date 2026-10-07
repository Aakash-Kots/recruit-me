import { subDays } from "date-fns";
import {
  COPILOT_DELETED_THREAD_RETENTION_DAYS,
  COPILOT_THREAD_PURGE_BATCH_SIZE,
} from "@/lib/constants/copilot";
import { purgeDeletedCopilotThreads } from "@/server/services/copilot/purge-deleted-copilot-threads";

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Permanently delete one batch of copilot threads deleted longer ago than retention. */
export async function executePurgeDeletedThreadsActivity(): Promise<number> {
  return purgeDeletedCopilotThreads({
    cutoff: subDays(new Date(), COPILOT_DELETED_THREAD_RETENTION_DAYS),
    limit: COPILOT_THREAD_PURGE_BATCH_SIZE,
  });
}
