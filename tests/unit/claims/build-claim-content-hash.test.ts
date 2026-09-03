import { describe, expect, test } from "vitest";
import { ClaimSourceKind, ClaimType } from "@/lib/enums/claims";
import { buildClaimContentHash } from "@/server/services/claims/helpers";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BASE = {
  sourceKind: ClaimSourceKind.Experience,
  claimType: ClaimType.Technology,
  normalizedSubject: "go",
  assertedFrom: new Date("2022-01-01T00:00:00.000Z"),
  assertedUntil: new Date("2024-03-01T00:00:00.000Z"),
  isCurrent: false,
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildClaimContentHash", () => {
  test("the same claim hashes the same across calls", () => {
    expect(buildClaimContentHash(BASE)).toBe(buildClaimContentHash(BASE));
  });

  test("two Date objects for one UTC day hash alike", () => {
    // The whole reuse win rests on this: a re-parse builds fresh Date objects,
    // and they must not read as a different claim.
    expect(
      buildClaimContentHash({
        ...BASE,
        assertedFrom: new Date("2022-01-01T00:00:00.000Z"),
      }),
    ).toBe(buildClaimContentHash(BASE));
  });

  test.each([
    ["source kind", { sourceKind: ClaimSourceKind.Skills }],
    ["claim type", { claimType: ClaimType.Ownership }],
    ["normalized subject", { normalizedSubject: "rust" }],
    ["asserted from", { assertedFrom: new Date("2022-02-01T00:00:00.000Z") }],
    ["asserted until", { assertedUntil: null }],
    ["is current", { isCurrent: true }],
  ])("a different %s is a different claim", (_label, overrides) => {
    expect(buildClaimContentHash({ ...BASE, ...overrides })).not.toBe(
      buildClaimContentHash(BASE),
    );
  });

  test("the window bounds are positional, not a set", () => {
    const dated = new Date("2022-01-01T00:00:00.000Z");
    expect(
      buildClaimContentHash({
        ...BASE,
        assertedFrom: null,
        assertedUntil: dated,
      }),
    ).not.toBe(
      buildClaimContentHash({
        ...BASE,
        assertedFrom: dated,
        assertedUntil: null,
      }),
    );
  });

  test("a subject full of separators cannot alias onto another claim", () => {
    // JSON-encoded rather than joined, so a subject cannot forge a field break.
    expect(
      buildClaimContentHash({ ...BASE, normalizedSubject: 'go","ownership' }),
    ).not.toBe(
      buildClaimContentHash({ ...BASE, normalizedSubject: 'go", "ownership' }),
    );
  });
});
