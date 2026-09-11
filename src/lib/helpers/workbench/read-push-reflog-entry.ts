import type {
  PushReflogEntry,
  ReadPushReflogEntryInput,
} from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// What git writes into a remote-tracking ref's reflog when a push moves it;
// a fetch or pull writes `fetch: …` or `pull: …` instead.
const PUSH_REFLOG_SUBJECT = "update by push";

const REFLOG_FIELD_SEPARATOR = "\u0000";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The git hook fires for every move of a remote-tracking ref, including the
// daemon's own fetches, so only the reflog can say whether a push caused it.
/** Confirm a remote-tracking ref move was a push, and find where it moved from. */
export function readPushReflogEntry({
  reflog,
  newSha,
}: ReadPushReflogEntryInput): PushReflogEntry | null {
  const entries = reflog
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => line.split(REFLOG_FIELD_SEPARATOR));
  const index = entries.findIndex(([sha]) => sha === newSha);
  const subject = entries[index]?.[1];

  if (subject !== PUSH_REFLOG_SUBJECT) return null;

  return { previousRemoteSha: entries[index + 1]?.[0] ?? null };
}
