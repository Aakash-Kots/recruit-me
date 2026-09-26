import type { DefineToolInput, ToolDefinition } from "@/lib/types/ai";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Erases a typed definition into the heterogeneous-array shape. The loop validates
// `raw` against `inputSchema` before calling execute, so the cast only recovers the
// type the erasure dropped — it never asserts an unchecked shape.
/** Tie a tool's input schema to its typed execute, returning the storable definition. */
export function defineTool<TName extends string, TInput>(
  input: DefineToolInput<TName, TInput>,
): ToolDefinition<TName> {
  return {
    name: input.name,
    description: input.description,
    inputSchema: input.inputSchema,
    execute: (raw, context) => input.execute(raw as TInput, context),
  };
}
