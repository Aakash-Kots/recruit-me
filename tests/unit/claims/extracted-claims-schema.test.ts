import { describe, expect, test } from "vitest";
import { z } from "zod/v4";
import { ClaimType, ClaimVerifiability } from "@/lib/enums/claims";
import { classifiedSkillsSchema, extractedClaimsSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildClaim(overrides: Record<string, unknown> = {}) {
  return {
    experienceNumber: 1,
    claimType: ClaimType.Technology,
    verifiability: ClaimVerifiability.Verifiable,
    statement: "Built services in Go",
    subject: "Go",
    sourceQuote: "Rebuilt the payments pipeline in Go",
    ...overrides,
  };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("extractedClaimsSchema", () => {
  test("a well-formed batch of claims is accepted", () => {
    const result = extractedClaimsSchema.safeParse({
      claims: [buildClaim(), buildClaim({ experienceNumber: 2 })],
    });
    expect(result.success).toBe(true);
  });

  test("an experience that yielded no claims is accepted", () => {
    expect(extractedClaimsSchema.safeParse({ claims: [] }).success).toBe(true);
  });

  test("a claim type outside the enum is rejected", () => {
    const result = extractedClaimsSchema.safeParse({
      claims: [buildClaim({ claimType: "vibes" })],
    });
    expect(result.success).toBe(false);
  });

  test("a claim missing its source quote is rejected", () => {
    const { sourceQuote: _omitted, ...withoutQuote } = buildClaim();
    expect(
      extractedClaimsSchema.safeParse({ claims: [withoutQuote] }).success,
    ).toBe(false);
  });

  // OpenRouter's strict structured outputs reject a schema whose root is an
  // array, and withClosedObjects only rewrites object nodes, so an array root
  // would also be sent unclosed. Both fail the request rather than a parse.
  test("the schema root is an object, as strict structured outputs require", () => {
    expect(z.toJSONSchema(extractedClaimsSchema, { io: "output" }).type).toBe(
      "object",
    );
    expect(z.toJSONSchema(classifiedSkillsSchema, { io: "output" }).type).toBe(
      "object",
    );
  });

  // Enum members must reach the wire as their string values: the pgEnum column
  // accepts those exact strings and nothing else.
  test("enum fields serialise to the values the database column accepts", () => {
    const jsonSchema = z.toJSONSchema(extractedClaimsSchema, { io: "output" });
    const claimProperties = jsonSchema.properties?.claims;
    expect(JSON.stringify(claimProperties)).toContain("role_seniority");
    expect(JSON.stringify(claimProperties)).toContain("partially_verifiable");
  });
});
