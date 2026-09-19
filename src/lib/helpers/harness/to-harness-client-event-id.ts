import { HARNESS_EVENT_NAMESPACE } from "@/lib/constants/harness";
import type { ClaudeHookEventName } from "@/lib/enums/harness";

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
/* Helpers */
// /////////////////////////////////////////////

function uuidToBytes(uuid: string): Uint8Array {
  const hex = uuid.replaceAll("-", "");
  return Uint8Array.from({ length: 16 }, (_, index) =>
    Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16),
  );
}

function formatUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (byte) =>
    (byte ?? 0).toString(16).padStart(2, "0"),
  ).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

// A name-based v5 uuid over SHA-1, so the same (namespace, name) always yields
// the same id across processes without a shared counter or table.
async function uuidv5(namespace: string, name: string): Promise<string> {
  const namespaceBytes = uuidToBytes(namespace);
  const nameBytes = new TextEncoder().encode(name);
  const input = new Uint8Array(namespaceBytes.length + nameBytes.length);
  input.set(namespaceBytes);
  input.set(nameBytes, namespaceBytes.length);

  const digest = new Uint8Array(await crypto.subtle.digest("SHA-1", input));
  const bytes = digest.slice(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  return formatUuid(bytes);
}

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
  return uuidv5(
    HARNESS_EVENT_NAMESPACE,
    `${key.sessionId}|${key.hookEventName}|${key.discriminator}`,
  );
}
