import { describe, expect, test } from "vitest";
import { z } from "zod/v4";
import { toStrictJsonSchema } from "@/lib/helpers/ai/to-strict-json-schema";
import { copilotPageInputSchema, getWindowInputSchema } from "@/lib/schemas";
import {
  fillNullableKeys,
  toMcpInputSchema,
} from "../../../server/lib/helpers/workspace-mcp/to-mcp-input-schema";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toMcpInputSchema", () => {
  test("drops null-accepting keys from required and keeps the rest", () => {
    const { jsonSchema, nullableKeys } = toMcpInputSchema(
      copilotPageInputSchema,
    );

    expect(nullableKeys.sort()).toEqual(["cursor", "limit"]);
    expect(jsonSchema.required).toEqual(["assessmentId"]);
    expect(jsonSchema.type).toBe("object");
    expect(jsonSchema).not.toHaveProperty("$schema");
  });

  test("a refined schema still lists its null-accepting keys", () => {
    const { jsonSchema, nullableKeys } = toMcpInputSchema(getWindowInputSchema);

    expect(nullableKeys.sort()).toEqual([
      "cursor",
      "from",
      "fromTurnKey",
      "to",
      "toTurnKey",
    ]);
    expect(jsonSchema.required).toEqual(["assessmentId", "includePatches"]);
  });
});

describe("getWindowInputSchema", () => {
  const base = {
    assessmentId: "asm_1",
    fromTurnKey: null,
    toTurnKey: null,
    from: null,
    to: null,
    includePatches: false,
    cursor: null,
  };

  test("takes a turn range, a single turn, or a time range", () => {
    expect(
      getWindowInputSchema.safeParse({
        ...base,
        fromTurnKey: "E:t1",
        toTurnKey: "E:t2",
      }).success,
    ).toBe(true);
    expect(
      getWindowInputSchema.safeParse({ ...base, fromTurnKey: "E:t1" }).success,
    ).toBe(true);
    expect(
      getWindowInputSchema.safeParse({
        ...base,
        from: "2026-10-05T14:00:00Z",
        to: "2026-10-05T14:30:00Z",
      }).success,
    ).toBe(true);
  });

  test("refuses no range, half a time range, or turns and times together", () => {
    expect(getWindowInputSchema.safeParse(base).success).toBe(false);
    expect(
      getWindowInputSchema.safeParse({ ...base, from: "2026-10-05T14:00:00Z" })
        .success,
    ).toBe(false);
    expect(
      getWindowInputSchema.safeParse({ ...base, toTurnKey: "E:t2" }).success,
    ).toBe(false);
    expect(
      getWindowInputSchema.safeParse({
        ...base,
        fromTurnKey: "E:t1",
        from: "2026-10-05T14:00:00Z",
        to: "2026-10-05T14:30:00Z",
      }).success,
    ).toBe(false);
  });

  test("converts to a strict JSON schema requiring every key", () => {
    const strict = toStrictJsonSchema(
      z.toJSONSchema(getWindowInputSchema, { io: "input" }),
    );

    expect(strict).toMatchObject({
      type: "object",
      additionalProperties: false,
      required: Object.keys(base),
    });
  });
});

describe("fillNullableKeys", () => {
  test("sets omitted null-accepting keys to null without overriding given ones", () => {
    expect(
      fillNullableKeys({ assessmentId: "asm_1", limit: 5 }, [
        "cursor",
        "limit",
      ]),
    ).toEqual({ assessmentId: "asm_1", cursor: null, limit: 5 });
  });
});
