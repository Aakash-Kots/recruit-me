import { describe, expect, test } from "vitest";
import { copilotPageInputSchema } from "@/lib/schemas";
import {
  fillNullableKeys,
  toMcpInputSchema,
} from "../../../server/lib/helpers/workspace-mcp/to-mcp-input-schema";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toMcpInputSchema", () => {
  test("drops null-accepting keys from required and keeps the rest", () => {
    const { jsonSchema, nullableKeys } = toMcpInputSchema(copilotPageInputSchema);

    expect(nullableKeys.sort()).toEqual(["cursor", "limit"]);
    expect(jsonSchema.required).toEqual(["assessmentId"]);
    expect(jsonSchema.type).toBe("object");
    expect(jsonSchema).not.toHaveProperty("$schema");
  });
});

describe("fillNullableKeys", () => {
  test("sets omitted null-accepting keys to null without overriding given ones", () => {
    expect(
      fillNullableKeys({ assessmentId: "asm_1", limit: 5 }, ["cursor", "limit"]),
    ).toEqual({ assessmentId: "asm_1", cursor: null, limit: 5 });
  });
});
