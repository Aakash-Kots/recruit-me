import { z } from "zod/v4";
import type { McpInputSchema } from "../../types/workspace-mcp";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The copilot's schemas mark optional inputs `.nullable()` so a strict model sends
// null; an MCP host reads `required` literally, so those keys become omittable here.
/** A tool input schema as MCP `tools/list` advertises it, with its null-accepting keys made optional. */
export function toMcpInputSchema(schema: z.ZodType): McpInputSchema {
  const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(schema, {
    io: "input",
  });
  const nullableKeys =
    schema instanceof z.ZodObject
      ? Object.entries(schema.shape)
          .filter(([, field]) => z.safeParse(field, null).success)
          .map(([key]) => key)
      : [];
  const required = Array.isArray(jsonSchema.required)
    ? jsonSchema.required.filter(
        (key) => typeof key === "string" && !nullableKeys.includes(key),
      )
    : [];
  return { jsonSchema: { ...jsonSchema, required }, nullableKeys };
}

/** Call arguments with every omitted null-accepting key set to null, as the tool's schema expects. */
export function fillNullableKeys(
  input: Record<string, unknown>,
  nullableKeys: readonly string[],
): Record<string, unknown> {
  return {
    ...Object.fromEntries(nullableKeys.map((key) => [key, null])),
    ...input,
  };
}
