import { describe, expect, test } from "vitest";
import { CopilotBriefEditError } from "@/lib/errors/copilot";
import { applyBriefBodyEdits } from "@/lib/helpers/copilot/apply-brief-body-edits";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BODY = "## Build\n\nA ledger.\n\n## Hand in\n\nA README.";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("applyBriefBodyEdits", () => {
  test("applies each edit in turn, a later edit seeing an earlier one's text", () => {
    expect(
      applyBriefBodyEdits({
        body: BODY,
        edits: [
          { find: "A ledger.", replace: "A ledger with refunds." },
          { find: "with refunds", replace: "with refunds and disputes" },
        ],
      }),
    ).toBe(
      "## Build\n\nA ledger with refunds and disputes.\n\n## Hand in\n\nA README.",
    );
  });

  test("writes replacement text literally, even with $ patterns", () => {
    expect(
      applyBriefBodyEdits({
        body: BODY,
        edits: [{ find: "A README.", replace: "$& and $1" }],
      }),
    ).toBe("## Build\n\nA ledger.\n\n## Hand in\n\n$& and $1");
  });

  test("names the edit whose find text is missing", () => {
    expect(() =>
      applyBriefBodyEdits({
        body: BODY,
        edits: [
          { find: "A ledger.", replace: "A queue." },
          { find: "A changelog.", replace: "x" },
        ],
      }),
    ).toThrow(
      new CopilotBriefEditError(
        "Edit 2: its find text is not in the brief. Copy it exactly from get_role_assessment.",
      ),
    );
  });

  test("refuses a find text that matches more than once", () => {
    expect(() =>
      applyBriefBodyEdits({
        body: BODY,
        edits: [{ find: "## ", replace: "### " }],
      }),
    ).toThrow(CopilotBriefEditError);
  });
});
