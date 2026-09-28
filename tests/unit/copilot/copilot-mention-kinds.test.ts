import { describe, expect, test } from "vitest";
import {
  COPILOT_MENTION_GROUP_LABELS,
  COPILOT_MENTION_KINDS,
  COPILOT_TOOL_EFFECT,
  COPILOT_TOOL_ENTITY_ARG,
} from "@/lib/constants/copilot";
import {
  CopilotEntityKind,
  CopilotToolEffect,
  CopilotToolName,
} from "@/lib/enums/copilot";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("COPILOT_MENTION_KINDS", () => {
  test("gives every mentionable kind a group heading, and no other kind one", () => {
    expect(Object.keys(COPILOT_MENTION_GROUP_LABELS).sort()).toEqual(
      [...COPILOT_MENTION_KINDS].sort(),
    );
  });

  // Pinning is worth offering only if it saves the model a search.
  test("offers only kinds some read tool takes the id of", () => {
    const readableKinds = new Set(
      Object.values(CopilotToolName)
        .filter((tool) => COPILOT_TOOL_EFFECT[tool] === CopilotToolEffect.Read)
        .map((tool) => COPILOT_TOOL_ENTITY_ARG[tool]),
    );

    for (const kind of COPILOT_MENTION_KINDS) {
      expect(readableKinds.has(kind)).toBe(true);
    }
  });

  test("leaves role candidates out", () => {
    expect(COPILOT_MENTION_KINDS).not.toContain(CopilotEntityKind.RoleCandidate);
  });
});
