// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToUuidV5Input = {
  namespace: string;
  name: string;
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

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A name-based v5 uuid over SHA-1, so the same (namespace, name) always yields
// the same id across processes without a shared counter or table.
/** Derive the deterministic RFC 4122 v5 uuid for a name within a namespace. */
export async function toUuidV5({
  namespace,
  name,
}: ToUuidV5Input): Promise<string> {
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
