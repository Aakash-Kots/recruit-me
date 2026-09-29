import { describe, expect, test } from "vitest";
import { CompanyDocumentType } from "@/lib/enums/company-context";
import {
  CopilotMessagePayloadKind,
  CopilotMessageStatus,
  CopilotToolName,
} from "@/lib/enums/copilot";
import {
  buildCompanyCitationLinks,
  linkCompanyCitations,
} from "@/lib/helpers/company-context/build-company-citation-links";
import type { CompanyContextToolResult } from "@/lib/schemas";
import type { CopilotToolMessageView } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildStepInput = {
  name?: CopilotToolName;
  result: string | null;
  isError?: boolean;
  truncated?: boolean;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildToolResult(key: string, uri: string | null): string {
  const result: CompanyContextToolResult = {
    hits: [
      {
        key,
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

function buildStep({
  name = CopilotToolName.SearchCompanyContext,
  result,
  isError = false,
  truncated = false,
}: BuildStepInput): CopilotToolMessageView {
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

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SETTINGS_ANCHOR = "/org/acme/settings/company-context#document-doc-1";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildCompanyCitationLinks", () => {
  test("links a web document to its own address", () => {
    const links = buildCompanyCitationLinks({
      steps: [
        buildStep({
          result: buildToolResult("K:chunk-1", "https://wiki.acme.dev/on-call"),
        }),
      ],
      orgSlug: "acme",
    });
    expect(links.get("K:chunk-1")).toBe("https://wiki.acme.dev/on-call");
  });

  test.each([
    ["no address", null],
    ["a script address", "javascript:alert(1)"],
    ["a storage path", "company-context/doc-1.pdf"],
  ])("links a document with %s to its settings row", (_label, uri) => {
    const links = buildCompanyCitationLinks({
      steps: [buildStep({ result: buildToolResult("K:chunk-1", uri) })],
      orgSlug: "acme",
    });
    expect(links.get("K:chunk-1")).toBe(SETTINGS_ANCHOR);
  });

  test("ignores failed, truncated, unreadable and other tools' results", () => {
    const result = buildToolResult("K:chunk-1", null);
    const links = buildCompanyCitationLinks({
      steps: [
        buildStep({ result, isError: true }),
        buildStep({ result, truncated: true }),
        buildStep({ result, name: CopilotToolName.SearchWorkspace }),
        buildStep({ result: '{"hits": [' }),
        buildStep({ result: null }),
      ],
      orgSlug: "acme",
    });
    expect(links.size).toBe(0);
  });
});

describe("linkCompanyCitations", () => {
  test("links only the keys a search returned", () => {
    const links = new Map([["K:chunk-1", SETTINGS_ANCHOR]]);
    expect(
      linkCompanyCitations(
        "Weekly rotations K:chunk-1, see also K:made-up.",
        links,
      ),
    ).toBe(
      `Weekly rotations [K:chunk-1](${SETTINGS_ANCHOR}), see also K:made-up.`,
    );
  });

  test("leaves text alone when nothing was searched", () => {
    expect(linkCompanyCitations("Nothing to cite K:chunk-1.", new Map())).toBe(
      "Nothing to cite K:chunk-1.",
    );
  });
});
