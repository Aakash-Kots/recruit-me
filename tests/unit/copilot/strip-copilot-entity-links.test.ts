import { describe, expect, test } from "vitest";
import { stripCopilotEntityLinks } from "@/lib/helpers/copilot/strip-copilot-entity-links";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("stripCopilotEntityLinks", () => {
  test("keeps only the names of entity links", () => {
    expect(
      stripCopilotEntityLinks(
        "[Backend](R:role_1) has [Priya Shah](P:prof_1) on [Take-home](B:ra_1).",
      ),
    ).toBe("Backend has Priya Shah on Take-home.");
  });

  test("keeps only the text of citation links", () => {
    expect(
      stripCopilotEntityLinks(
        "She tested first [prompt at 14:32](cite:E:ev_1), per [Handbook](cite:K:chunk_1).",
      ),
    ).toBe("She tested first prompt at 14:32, per Handbook.");
  });

  test("leaves other links and bare keys alone", () => {
    const text = "See [the handbook](https://example.com) and K:chunk-1.";

    expect(stripCopilotEntityLinks(text)).toBe(text);
  });
});
