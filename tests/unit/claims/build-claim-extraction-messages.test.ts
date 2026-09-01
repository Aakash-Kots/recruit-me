import { describe, expect, test } from "vitest";
import { MessageRole } from "@/lib/enums/ai";
import { buildClaimExtractionMessages } from "@/lib/helpers/claims/build-claim-extraction-messages";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildClaimExtractionMessages", () => {
  test("the rubric leads and the batch follows", () => {
    const [system, user] = buildClaimExtractionMessages(["Engineer at Acme"]);
    expect(system?.role).toBe(MessageRole.System);
    expect(user?.role).toBe(MessageRole.User);
  });

  // The rubric is the versioned artifact of this stage. If it varied per call
  // it could not be reviewed or diffed as one thing.
  test("the rubric is identical whatever batch it is sent with", () => {
    const [first] = buildClaimExtractionMessages(["Engineer at Acme"]);
    const [second] = buildClaimExtractionMessages(["Designer at Globex", "b"]);
    expect(first?.content).toBe(second?.content);
  });

  test("every experience is numbered so claims can be attributed back", () => {
    const [, user] = buildClaimExtractionMessages(["first role", "second role"]);
    expect(user?.content).toContain('<experience number="1">');
    expect(user?.content).toContain('<experience number="2">');
    expect(user?.content).toContain("first role");
    expect(user?.content).toContain("second role");
  });

  test("the rubric states the verifiability labels the schema accepts", () => {
    const [system] = buildClaimExtractionMessages(["role"]);
    expect(system?.content).toContain("partially_verifiable");
    expect(system?.content).toContain("not_verifiable");
  });
});
