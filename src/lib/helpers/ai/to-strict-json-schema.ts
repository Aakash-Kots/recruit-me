// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Strict-mode JSON schema (OpenAI/OpenRouter/NVIDIA) rejects any object that does
// not forbid extra keys and require all its properties, at every level.
/** Force every object node closed, which strict-mode schema enforcement requires. */
export function toStrictJsonSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(toStrictJsonSchema);
  if (node === null || typeof node !== "object") return node;

  const mapped = Object.fromEntries(
    Object.entries(node as Record<string, unknown>).map(([key, value]) => [
      key,
      toStrictJsonSchema(value),
    ]),
  );
  if (mapped.type !== "object") return mapped;

  const properties = (mapped.properties ?? {}) as Record<string, unknown>;
  return {
    ...mapped,
    additionalProperties: false,
    required: Object.keys(properties),
  };
}
