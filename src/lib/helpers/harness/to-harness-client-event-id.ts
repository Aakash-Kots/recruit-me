import { HARNESS_EVENT_NAMESPACE } from "@/lib/constants/harness";
import type { ClaudeHookEventName } from "@/lib/enums/harness";
import { toUuidV5 } from "@/lib/helpers/common/to-uuid-v5";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// A hook with a natural key (a prompt id, a tool use id) keys off it so a
// redelivered hook resolves to the same id and dedups; one without keys is
// random, since it carries nothing stable to key on.
type HarnessClientEventKey = {
  sessionId: string;
  hookEventName: ClaudeHookEventName;
  /** The hook's own id for the thing it reports (prompt or tool use), when it has one. */
  discriminator: string | null;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The server stamps a client event id the hook never sent, so idempotency has to
// be derived from what the hook does carry; the same derivation later recovers a
// prompt's id from a Stop's prompt_id to read back its timing.
/** Derive a stable client event id for a keyed hook, or a fresh random one otherwise. */
export function toHarnessClientEventId(
  key: HarnessClientEventKey,
): Promise<string> {
  if (key.discriminator === null) return Promise.resolve(crypto.randomUUID());
  return toUuidV5({
    namespace: HARNESS_EVENT_NAMESPACE,
    name: `${key.sessionId}|${key.hookEventName}|${key.discriminator}`,
  });
}
