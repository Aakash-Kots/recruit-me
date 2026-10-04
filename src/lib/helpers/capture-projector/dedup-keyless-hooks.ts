import { CAPTURE_KEYLESS_DEDUP_WINDOW_MS } from "@/lib/constants/capture";
import { ClaudeHookEventName } from "@/lib/enums/harness";
import { toCanonicalJson } from "@/lib/helpers/common/to-canonical-json";
import type { ProjectedHookEvent } from "@/lib/types/capture";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The hooks `toClaudeHookDiscriminator` gives no key, so each delivery of one
// gets a random seq and a second settings file's copy lands as a second event.
const KEYLESS_HOOK_NAMES: ReadonlySet<ClaudeHookEventName> = new Set([
  ClaudeHookEventName.SessionEnd,
  ClaudeHookEventName.PermissionRequest,
  ClaudeHookEventName.PermissionDenied,
  ClaudeHookEventName.Notification,
  ClaudeHookEventName.PreCompact,
  ClaudeHookEventName.PostCompact,
  ClaudeHookEventName.ConfigChange,
  ClaudeHookEventName.PostModelSwitch,
  ClaudeHookEventName.CwdChanged,
]);

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Expects events sorted by (occurred_at, id), so the copy kept is the earliest.
/** Drop keyless hooks identical to one kept on the same stream within the dedup window. */
export function dedupKeylessHooks(
  events: readonly ProjectedHookEvent[],
): ProjectedHookEvent[] {
  const lastKeptAtByKey = new Map<string, number>();
  return events.filter((event) => {
    if (!KEYLESS_HOOK_NAMES.has(event.payload.hook_event_name)) return true;
    const key = `${event.streamId}|${toCanonicalJson(event.payload)}`;
    const occurredMs = event.occurredAt.getTime();
    const lastKeptAt = lastKeptAtByKey.get(key);
    if (
      lastKeptAt !== undefined &&
      occurredMs - lastKeptAt < CAPTURE_KEYLESS_DEDUP_WINDOW_MS
    ) {
      return false;
    }
    lastKeptAtByKey.set(key, occurredMs);
    return true;
  });
}
