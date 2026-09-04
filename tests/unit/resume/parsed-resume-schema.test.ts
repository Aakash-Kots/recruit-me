import { describe, expect, test } from "vitest";
import { z } from "zod/v4";
import { parsedResumeSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Guards the contract in src/server/ai/structured-completion.ts: it marks every
// property required and closes every object before sending the schema, so any
// shape that disagrees fails at runtime on a live model call instead of here.
function collectNodes(node: unknown): Record<string, unknown>[] {
  if (Array.isArray(node)) return node.flatMap(collectNodes);
  if (node === null || typeof node !== "object") return [];

  const record = node as Record<string, unknown>;
  return [record, ...Object.values(record).flatMap(collectNodes)];
}

function buildJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(parsedResumeSchema, { io: "output" }) as Record<
    string,
    unknown
  >;
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parsedResumeSchema", () => {
  // z.toJSONSchema throws on z.date(), z.bigint(), z.map(), and z.set(), so this
  // failing at all means an unrepresentable type crept into the schema.
  test("the schema can be expressed as JSON Schema", () => {
    expect(() => buildJsonSchema()).not.toThrow();
  });

  // Structured outputs force every property into `required`, so an `.optional()`
  // field makes the model emit null against a schema that rejects null — three
  // paid retries, then a hard failure, on every resume with a missing date.
  test("every property is required, so nothing is left optional", () => {
    for (const node of collectNodes(buildJsonSchema())) {
      if (node.type !== "object") continue;
      const properties = Object.keys(
        (node.properties ?? {}) as Record<string, unknown>,
      );
      const required = Array.isArray(node.required) ? node.required : [];
      expect(new Set(required)).toEqual(new Set(properties));
    }
  });

  test("absent values are expressed as nullable rather than omitted", () => {
    const parsed = parsedResumeSchema.safeParse({
      summary: null,
      experiences: [
        {
          companyName: "Northwind",
          title: "Member of Technical Staff",
          startedOn: null,
          endedOn: null,
          isCurrent: false,
          description: null,
        },
      ],
      skills: [],
      education: [],
      projects: [
        {
          name: "Analytical Engine",
          description: null,
          url: null,
          startedOn: null,
          endedOn: null,
        },
      ],
      certifications: [
        {
          name: "AWS Solutions Architect",
          issuer: null,
          issuedOn: null,
          credentialUrl: null,
        },
      ],
      links: [],
    });
    expect(parsed.success).toBe(true);
  });

  // require_parameters routes past endpoints that reject these keywords, which
  // can leave a model with no eligible provider at all.
  test("no string or array constraints reach the provider", () => {
    for (const node of collectNodes(buildJsonSchema())) {
      for (const keyword of [
        "pattern",
        "format",
        "minLength",
        "maxLength",
        "minItems",
        "maxItems",
      ]) {
        expect(node).not.toHaveProperty(keyword);
      }
    }
  });

  // The request strips only `$schema`, so a $ref-bearing schema would ship refs
  // the provider may not resolve.
  test("the schema is inlined rather than split into $defs", () => {
    const jsonSchema = buildJsonSchema();
    expect(jsonSchema).not.toHaveProperty("$defs");
    for (const node of collectNodes(jsonSchema)) {
      expect(node).not.toHaveProperty("$ref");
    }
  });

  // withClosedObjects overwrites a record's additionalProperties with `false`,
  // leaving a field the model can only ever return empty — and Zod accepts it.
  test("no object node is an open record", () => {
    for (const node of collectNodes(buildJsonSchema())) {
      if (node.type !== "object") continue;
      expect(typeof node.additionalProperties).not.toBe("object");
    }
  });
});
