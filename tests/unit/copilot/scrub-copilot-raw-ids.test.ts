import { describe, expect, test } from "vitest";
import { scrubCopilotRawIds } from "@/lib/helpers/copilot/scrub-copilot-raw-ids";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_ID = "3f2a9c1e-7b4d-4e8a-9c2f-1a2b3c4d5e6f";
const EVENT_ID = "0b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9";
const SHA = "9fceb02d0ae598e95dc970b74767f19372d61af8";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("scrubCopilotRawIds", () => {
  test("drops a bare record id and the label in front of it", () => {
    expect(scrubCopilotRawIds(`Role ${ROLE_ID} was updated.`)).toBe(
      "Role was updated.",
    );
    expect(scrubCopilotRawIds(`Created Backend (roleId: ${ROLE_ID}).`)).toBe(
      "Created Backend.",
    );
  });

  test("drops every kind of bare evidence key and the brackets they leave", () => {
    expect(
      scrubCopilotRawIds(
        `She wrote tests first (E:${EVENT_ID}, D:${EVENT_ID}) and pushed (C:${SHA.slice(0, 7)}; P:4; T:submitted).`,
      ),
    ).toBe("She wrote tests first and pushed.");
    expect(scrubCopilotRawIds(`Rotations are weekly [K:${EVENT_ID}].`)).toBe(
      "Rotations are weekly.",
    );
  });

  test("drops an entity code written outside a link and a full sha", () => {
    expect(scrubCopilotRawIds(`See R:${ROLE_ID} and commit ${SHA}.`)).toBe(
      "See and commit.",
    );
  });

  test("keeps ids inside link targets and code", () => {
    const text = `[Backend](R:${ROLE_ID}) ran \`git show ${SHA}\` [prompt at 14:32](cite:E:${EVENT_ID}).\n\n\`\`\`\nE:${EVENT_ID}\n\`\`\``;

    expect(scrubCopilotRawIds(text)).toBe(text);
  });

  test("leaves prose without ids exactly as written", () => {
    const text =
      "P: 3 people applied.  Two  spaces stay.\n\n| Name | Status |\n| --- | --- |\n| Priya | Active |";

    expect(scrubCopilotRawIds(text)).toBe(text);
  });

  test("does not mistake words ending in id for a label", () => {
    expect(scrubCopilotRawIds(`It was valid ${ROLE_ID}.`)).toBe(
      "It was valid.",
    );
  });
});
