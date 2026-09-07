import { describe, expect, test } from "vitest";
import { toCandidateDisplayName } from "@/lib/helpers/candidate-profile/to-candidate-display-name";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("toCandidateDisplayName", () => {
  test("passes a stored name through unchanged", () => {
    expect(toCandidateDisplayName("Ada Lovelace")).toBe("Ada Lovelace");
  });

  test("falls back when no name has been written yet", () => {
    expect(toCandidateDisplayName(null)).toBe("Unnamed candidate");
  });

  // An empty name is a write bug worth seeing rather than hiding, which is why
  // the helper coalesces on null instead of on falsiness.
  test("does not treat an empty name as missing", () => {
    expect(toCandidateDisplayName("")).toBe("");
  });
});
