import { describe, expect, test } from "vitest";
import { CompanyDocumentType } from "@/lib/enums/company-context";
import {
  CopilotCitationKind,
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotToolName,
} from "@/lib/enums/copilot";
import { addCopilotCitationTargets } from "@/lib/helpers/copilot/collect-copilot-citations";
import type { CompanyContextToolResult } from "@/lib/schemas";
import type {
  CopilotCitationTarget,
  CopilotToolMessageView,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToolRowInput = {
  name: CopilotToolName;
  result: string | null;
  isError?: boolean;
  truncated?: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EVENT_KEY = "E:0b1c2d3e-4f50-4617-8293-a4b5c6d7e8f9";
const CHANGE_KEY = "D:3f2a9c1e-7b4d-4e8a-9c2f-1a2b3c4d5e6f";
const CHUNK_KEY = "K:5e6f7a8b-9c0d-4e1f-8a2b-3c4d5e6f7a8b";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toolRow({
  name,
  result,
  isError = false,
  truncated = false,
}: ToolRowInput): CopilotToolMessageView {
  return {
    kind: CopilotMessagePayloadKind.Tool,
    ordinal: 1,
    status: CopilotMessageStatus.Completed,
    callId: "call_1",
    name,
    args: {},
    result,
    truncated,
    isError,
    action: null,
  };
}

function companySearchResult(uri: string | null): string {
  const result: CompanyContextToolResult = {
    hits: [
      {
        key: CHUNK_KEY,
        document: {
          id: "doc-1",
          title: "Handbook",
          uri,
          type: CompanyDocumentType.Handbook,
        },
        headingPath: ["On-call"],
        text: "Rotations are weekly.",
      },
    ],
    isRerankApplied: true,
  };
  return JSON.stringify(result);
}

function collect(
  rows: CopilotToolMessageView[],
): ReadonlyMap<string, CopilotCitationTarget> {
  return addCopilotCitationTargets(new Map(), rows);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("addCopilotCitationTargets", () => {
  test("collects every evidence key a read returned, by kind", () => {
    const citations = collect([
      toolRow({
        name: CopilotToolName.ListTurns,
        result: JSON.stringify({
          turns: [{ key: EVENT_KEY, sessionKey: "S:1" }],
          changes: [{ key: CHANGE_KEY }],
          commits: [{ key: "C:9fceb02" }],
          refs: ["P:4", "T:submitted", "T:not_a_milestone"],
        }),
      }),
    ]);

    expect(Object.fromEntries(citations)).toEqual({
      [EVENT_KEY]: { kind: CopilotCitationKind.SessionActivity },
      [CHANGE_KEY]: { kind: CopilotCitationKind.SessionActivity },
      "C:9fceb02": { kind: CopilotCitationKind.Commit },
      "P:4": { kind: CopilotCitationKind.PullRequest },
      "T:submitted": { kind: CopilotCitationKind.Milestone },
    });
  });

  test("reads keys from a truncated result and from rendered window rows", () => {
    const citations = collect([
      toolRow({
        name: CopilotToolName.GetWindow,
        result: `14:32:05  ${EVENT_KEY}  prompt "add tests"\n14:33:10  ${CHANGE_KEY}  edit src/a.ts`,
      }),
      toolRow({
        name: CopilotToolName.ListCommits,
        result: '{"commits":[{"key":"C:9fceb02","subj',
        truncated: true,
      }),
    ]);

    expect([...citations.keys()].sort()).toEqual(
      ["C:9fceb02", CHANGE_KEY, EVENT_KEY].sort(),
    );
  });

  test("ignores failed calls and proposals", () => {
    const result = JSON.stringify({ key: EVENT_KEY });
    const citations = collect([
      toolRow({ name: CopilotToolName.ListTurns, result, isError: true }),
      toolRow({ name: CopilotToolName.UpdateRole, result }),
      toolRow({ name: CopilotToolName.ListTurns, result: null }),
    ]);

    expect(citations.size).toBe(0);
  });

  test("keeps a web document's own address", () => {
    const citations = collect([
      toolRow({
        name: CopilotToolName.SearchCompanyContext,
        result: companySearchResult("https://wiki.acme.dev/on-call"),
      }),
    ]);

    expect(citations.get(CHUNK_KEY)).toEqual({
      kind: CopilotCitationKind.CompanyDocument,
      documentId: "doc-1",
      documentUri: "https://wiki.acme.dev/on-call",
    });
  });

  test.each([
    ["no address", null],
    ["a script address", "javascript:alert(1)"],
    ["a storage path", "company-context/doc-1.pdf"],
  ])("drops the address of a document with %s", (_label, uri) => {
    const citations = collect([
      toolRow({
        name: CopilotToolName.SearchCompanyContext,
        result: companySearchResult(uri),
      }),
    ]);

    expect(citations.get(CHUNK_KEY)).toEqual({
      kind: CopilotCitationKind.CompanyDocument,
      documentId: "doc-1",
      documentUri: null,
    });
  });

  test("ignores a truncated or unreadable company search", () => {
    const citations = collect([
      toolRow({
        name: CopilotToolName.SearchCompanyContext,
        result: companySearchResult(null),
        truncated: true,
      }),
      toolRow({
        name: CopilotToolName.SearchCompanyContext,
        result: '{"hits": [',
      }),
    ]);

    expect(citations.size).toBe(0);
  });

  test("returns the same map when no row adds a key", () => {
    const current = collect([
      toolRow({ name: CopilotToolName.ListTurns, result: EVENT_KEY }),
    ]);

    expect(
      addCopilotCitationTargets(current, [
        toolRow({ name: CopilotToolName.GetWindow, result: EVENT_KEY }),
      ]),
    ).toBe(current);
  });
});
