import {
  COPILOT_CITATION_KEY_PATTERNS,
  COPILOT_TOOL_EFFECT,
} from "@/lib/constants/copilot";
import {
  CopilotCitationKind,
  CopilotMessagePayloadKind,
  CopilotToolEffect,
  CopilotToolName,
} from "@/lib/enums/copilot";
import { companyContextToolResultSchema } from "@/lib/schemas";
import type {
  CopilotCitationTarget,
  CopilotEvidenceCitationTarget,
  CopilotMessageView,
  CopilotToolMessageView,
} from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CitationEntry = readonly [string, CopilotCitationTarget];

type EvidenceKeyMatcher = {
  kind: CopilotEvidenceCitationTarget["kind"];
  pattern: RegExp;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SAFE_LINK_PROTOCOLS: readonly string[] = ["http:", "https:"];

// Results are scanned as text, so a key in a truncated result or in get_window's
// rendered rows counts as well as one in a JSON field.
const EVIDENCE_KEY_MATCHERS: readonly EvidenceKeyMatcher[] = (
  [
    CopilotCitationKind.SessionActivity,
    CopilotCitationKind.Commit,
    CopilotCitationKind.PullRequest,
    CopilotCitationKind.Milestone,
  ] as const
).map((kind) => ({
  kind,
  pattern: new RegExp(
    `(?<![\\w:])${COPILOT_CITATION_KEY_PATTERNS[kind]}(?![\\w-])`,
    "g",
  ),
}));

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Markdown links render without href sanitising, so only a web URL is trusted;
// anything else opens the document's row in settings instead.
function toSafeDocumentUri(uri: string | null): string | null {
  if (uri === null || !URL.canParse(uri)) return null;
  return SAFE_LINK_PROTOCOLS.includes(new URL(uri).protocol) ? uri : null;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** Every company passage key a whole search result returned, with its document. */
function collectCompanyCitations(result: string): CitationEntry[] {
  const parsed = companyContextToolResultSchema.safeParse(parseJson(result));
  if (!parsed.success) return [];
  return parsed.data.hits.map((hit) => [
    hit.key,
    {
      kind: CopilotCitationKind.CompanyDocument,
      documentId: hit.document.id,
      documentUri: toSafeDocumentUri(hit.document.uri),
    },
  ]);
}

/** Every candidate evidence key written anywhere in a result. */
function collectEvidenceCitations(result: string): CitationEntry[] {
  return EVIDENCE_KEY_MATCHERS.flatMap(({ kind, pattern }) =>
    [...result.matchAll(pattern)].map(
      ([key]): CitationEntry => [key, { kind }],
    ),
  );
}

// A failed call's text may echo keys the model guessed, and a proposal returns
// none, so only a read that returned counts; a cut search loses its document.
/** Every citation target one settled tool row returned. */
function collectFromToolRow(row: CopilotToolMessageView): CitationEntry[] {
  if (
    row.isError ||
    row.result === null ||
    COPILOT_TOOL_EFFECT[row.name] !== CopilotToolEffect.Read
  ) {
    return [];
  }
  if (row.name === CopilotToolName.SearchCompanyContext) {
    return row.truncated ? [] : collectCompanyCitations(row.result);
  }
  return collectEvidenceCitations(row.result);
}

// /////////////////////////////////////////////
/* Helpers — export */
// /////////////////////////////////////////////

// Returning the same map when nothing is new keeps context consumers still while
// an answer streams, since most frames return no new key.
/** The known citation targets plus any new ones the rows' reads returned, or the same map when there are none. */
export function addCopilotCitationTargets(
  current: ReadonlyMap<string, CopilotCitationTarget>,
  rows: CopilotMessageView[],
): ReadonlyMap<string, CopilotCitationTarget> {
  const fresh = rows
    .flatMap((row) =>
      row.kind === CopilotMessagePayloadKind.Tool
        ? collectFromToolRow(row)
        : [],
    )
    .filter(([key]) => !current.has(key));
  if (fresh.length === 0) return current;
  return new Map([...current, ...fresh]);
}
