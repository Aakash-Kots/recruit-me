import { describe, expect, test } from "vitest";
import { AGENTIC_CONDENSED_FORMAT_VERSION } from "@/lib/constants/agentic-profile";
import { AgenticCondensedRecordKind } from "@/lib/enums/agentic-profile";
import { WorkbenchToolKind } from "@/lib/enums/workbench";
import { summarizeCondensedRecords } from "@/lib/helpers/agentic-profile/summarize-condensed-records";
import type { CondensedRecord } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CondensedRecordBase = Pick<CondensedRecord, "v" | "ts" | "uuid" | "parentUuid">;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const RECORDS: CondensedRecord[] = [
  {
    ...toBase("2026-09-29T10:00:05.000Z"),
    kind: AgenticCondensedRecordKind.SessionMeta,
    version: "2.1.260",
    gitBranch: "main",
    cwd: ".",
    isSidechain: false,
    agentId: null,
    entrypoint: "cli",
  },
  {
    ...toBase("2026-09-29T10:00:01.000Z"),
    kind: AgenticCondensedRecordKind.UserPrompt,
    text: "add a health route",
    chars: 18,
    truncated: false,
    imageCount: 0,
    slashCommand: null,
    queued: false,
  },
  {
    ...toBase(null),
    kind: AgenticCondensedRecordKind.ToolUse,
    toolUseId: "t-1",
    toolName: "Read",
    detail: {
      toolKind: WorkbenchToolKind.FileRead,
      path: "src/app.ts",
      sensitive: false,
      offset: null,
      limit: null,
    },
  },
  {
    ...toBase("2026-09-29T10:00:09.000Z"),
    kind: AgenticCondensedRecordKind.Usage,
    messageId: "m-1",
    requestId: null,
    model: "claude-opus-5-5",
    inputTokens: 10,
    outputTokens: 5,
    cacheReadInputTokens: 0,
    cacheCreationInputTokens: 0,
  },
  {
    ...toBase("not a date"),
    kind: AgenticCondensedRecordKind.SessionMeta,
    version: "2.1.263",
    gitBranch: "main",
    cwd: ".",
    isSidechain: false,
    agentId: null,
    entrypoint: "cli",
  },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toBase(ts: string | null): CondensedRecordBase {
  return { v: AGENTIC_CONDENSED_FORMAT_VERSION, ts, uuid: null, parentUuid: null };
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("summarizeCondensedRecords", () => {
  test("counts prompts and tool calls, keeps the latest version and model, and spans the parseable times", () => {
    expect(summarizeCondensedRecords(RECORDS)).toEqual({
      recordCount: 5,
      promptCount: 1,
      toolUseCount: 1,
      claudeVersion: "2.1.263",
      model: "claude-opus-5-5",
      firstEventAt: new Date("2026-09-29T10:00:01.000Z"),
      lastEventAt: new Date("2026-09-29T10:00:09.000Z"),
    });
  });

  test("no records summarise to zero counts and no span", () => {
    expect(summarizeCondensedRecords([])).toEqual({
      recordCount: 0,
      promptCount: 0,
      toolUseCount: 0,
      claudeVersion: null,
      model: null,
      firstEventAt: null,
      lastEventAt: null,
    });
  });
});
