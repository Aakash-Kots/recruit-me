import { describe, expect, test } from "vitest";
import { buildBriefReadme } from "@/lib/helpers/assessments/build-brief-readme";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildBriefReadme", () => {
  test("is just the brief when no criteria are pinned", () => {
    expect(
      buildBriefReadme({
        briefTitle: "Payments API",
        briefBody: "Build it.",
        successCriteria: [],
      }),
    ).toBe("# Payments API\n\nBuild it.\n");
  });

  test("lists the criteria under What we'll check", () => {
    expect(
      buildBriefReadme({
        briefTitle: "Payments API",
        briefBody: "Build it.",
        successCriteria: [
          { id: "C1", text: "Charges are idempotent." },
          { id: "C2", text: "Lists paginate." },
        ],
      }),
    ).toBe(
      "# Payments API\n\nBuild it.\n\n## What we'll check\n\n- Charges are idempotent.\n- Lists paginate.\n",
    );
  });
});
