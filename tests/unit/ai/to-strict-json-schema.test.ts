import { describe, expect, test } from "vitest";
import { z } from "zod/v4";
import { toStrictJsonSchema } from "@/lib/helpers/ai/to-strict-json-schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JsonSchemaNode = {
  type?: string;
  additionalProperties?: boolean;
  required?: string[];
  properties?: Record<string, JsonSchemaNode>;
  items?: JsonSchemaNode;
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toStrictJsonSchema", () => {
  test("closes every object node and requires all of its keys", () => {
    const schema = z.object({
      query: z.string(),
      nested: z.object({ limit: z.number() }),
    });
    const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(schema, {
      io: "output",
    });

    const strict = toStrictJsonSchema(jsonSchema) as JsonSchemaNode;

    expect(strict.additionalProperties).toBe(false);
    expect(strict.required?.sort()).toEqual(["nested", "query"]);
    const nested = strict.properties?.nested;
    expect(nested?.additionalProperties).toBe(false);
    expect(nested?.required).toEqual(["limit"]);
  });

  test("descends into arrays of objects", () => {
    const schema = z.object({
      rows: z.array(z.object({ key: z.string() })),
    });
    const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(schema, {
      io: "output",
    });

    const strict = toStrictJsonSchema(jsonSchema) as JsonSchemaNode;
    const items = strict.properties?.rows?.items;

    expect(items?.additionalProperties).toBe(false);
    expect(items?.required).toEqual(["key"]);
  });

  test("leaves a non-object schema untouched", () => {
    expect(toStrictJsonSchema({ type: "string" })).toEqual({ type: "string" });
  });

  test("closes an object that declares no properties", () => {
    const strict = toStrictJsonSchema({ type: "object" }) as JsonSchemaNode;
    expect(strict.additionalProperties).toBe(false);
    expect(strict.required).toEqual([]);
  });
});
