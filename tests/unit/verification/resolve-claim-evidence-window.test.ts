import { describe, expect, test } from "vitest";
import { ClaimType } from "@/lib/enums/claims";
import { resolveClaimEvidenceWindow } from "@/lib/helpers/verification/resolve-claim-evidence-window";
import type { VerifiableClaim } from "@/lib/types/claims";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

const GATHERED_AT = new Date("2026-03-01T00:00:00.000Z");

function buildClaim(overrides: Partial<VerifiableClaim> = {}): VerifiableClaim {
  return {
    id: "claim-1",
    claimType: ClaimType.Technology,
    statement: "Built services in Go",
    subject: "Go",
    normalizedSubject: "go",
    assertedFrom: new Date("2022-01-01T00:00:00.000Z"),
    assertedUntil: new Date("2024-03-01T00:00:00.000Z"),
    isCurrent: false,
    ...overrides,
  };
}

function resolve(overrides: Partial<VerifiableClaim> = {}) {
  return resolveClaimEvidenceWindow({
    claim: buildClaim(overrides),
    gatheredAt: GATHERED_AT,
  });
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveClaimEvidenceWindow", () => {
  test("a dated claim keeps both of its ends", () => {
    const window = resolve();

    expect(window.fromIso?.slice(0, 10)).toBe("2022-01-01");
    expect(window.untilIso?.slice(0, 10)).toBe("2024-03-01");
    expect(window.isUnbounded).toBe(false);
  });

  // Inventing a period for a claim the resume never dated is how a false
  // contradicted gets manufactured, so the window stays open instead.
  test("a dateless, non-current claim is unbounded rather than windowed", () => {
    const window = resolve({
      assertedFrom: null,
      assertedUntil: null,
      isCurrent: false,
    });

    expect(window.isUnbounded).toBe(true);
    expect(window.fromIso).toBeNull();
    expect(window.untilIso).toBeNull();
  });

  test("an ongoing role runs to the moment evidence was gathered", () => {
    const window = resolve({ assertedUntil: null, isCurrent: true });

    expect(window.untilIso).toBe(GATHERED_AT.toISOString());
    expect(window.isOpenEnded).toBe(true);
    expect(window.isUnbounded).toBe(false);
  });

  // A stated end date is what the resume actually claims, so it wins over the
  // ongoing flag rather than being silently extended to today.
  test("a stated end date outranks the current flag", () => {
    const window = resolve({ isCurrent: true });

    expect(window.untilIso?.slice(0, 10)).toBe("2024-03-01");
    expect(window.isOpenEnded).toBe(false);
  });

  test("a claim open on the left is bounded, not unbounded", () => {
    const window = resolve({ assertedFrom: null });

    expect(window.isUnbounded).toBe(false);
    expect(window.fromIso).toBeNull();
    expect(window.monthCount).toBeNull();
  });

  test("a fully dated claim reports how many months it spans", () => {
    expect(resolve().monthCount).toBe(26);
  });
});
