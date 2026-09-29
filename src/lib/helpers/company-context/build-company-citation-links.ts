import { COMPANY_CHUNK_CITATION_KEY_PREFIX } from "@/lib/constants/company-context";
import { CopilotToolName } from "@/lib/enums/copilot";
import { companyContextToolResultSchema } from "@/lib/schemas";
import type { CopilotToolMessageView } from "@/lib/types/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildCompanyCitationLinksInput = {
  steps: CopilotToolMessageView[];
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SAFE_LINK_PROTOCOLS: readonly string[] = ["http:", "https:"];

const CITATION_KEY_PATTERN = new RegExp(
  `${COMPANY_CHUNK_CITATION_KEY_PREFIX}[A-Za-z0-9-]+`,
  "g",
);

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Markdown links render without href sanitising, so only a web URL is trusted;
// anything else links to the document's row in settings instead.
function toSafeDocumentUri(uri: string | null): string | null {
  if (uri === null || !URL.canParse(uri)) return null;
  return SAFE_LINK_PROTOCOLS.includes(new URL(uri).protocol) ? uri : null;
}

function parseToolResult(result: string | null): unknown {
  if (result === null) return null;
  try {
    return JSON.parse(result);
  } catch {
    return null;
  }
}

/** Map each company citation key the turn's searches returned to the page it opens. */
export function buildCompanyCitationLinks({
  steps,
  orgSlug,
}: BuildCompanyCitationLinksInput): ReadonlyMap<string, string> {
  const entries = steps.flatMap((step) => {
    if (
      step.name !== CopilotToolName.SearchCompanyContext ||
      step.isError ||
      step.truncated
    ) {
      return [];
    }
    const parsed = companyContextToolResultSchema.safeParse(
      parseToolResult(step.result),
    );
    if (!parsed.success) return [];

    return parsed.data.hits.map((hit): [string, string] => [
      hit.key,
      toSafeDocumentUri(hit.document.uri) ??
        `/org/${orgSlug}/settings/company-context#document-${hit.document.id}`,
    ]);
  });
  return new Map(entries);
}

// The model never writes an href: a key is linked only when a search in this
// turn returned it, and anything else stays plain text.
/** Turn every known company citation key in an answer into a Markdown link. */
export function linkCompanyCitations(
  text: string,
  links: ReadonlyMap<string, string>,
): string {
  if (links.size === 0) return text;
  return text.replace(CITATION_KEY_PATTERN, (key) => {
    const href = links.get(key);
    return href === undefined ? key : `[${key}](${href})`;
  });
}
