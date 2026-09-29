import { COMPANY_CHUNK_CITATION_KEY_PREFIX } from "@/lib/constants/company-context";
import type { CompanyContextToolResult } from "@/lib/schemas";
import type { CompanyContextSearchResult } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function fitsWithin(
  result: CompanyContextToolResult,
  maxChars: number,
): boolean {
  return JSON.stringify(result).length <= maxChars;
}

// Binary search for the largest per-hit text cap that still fits, so every kept
// passage is clipped by the same amount.
function clipTextsEvenly(
  result: CompanyContextToolResult,
  maxChars: number,
): CompanyContextToolResult {
  const clipTo = (limit: number): CompanyContextToolResult => ({
    ...result,
    hits: result.hits.map((hit) => ({
      ...hit,
      text: hit.text.slice(0, limit),
    })),
  });
  const longest = Math.max(0, ...result.hits.map((hit) => hit.text.length));

  const search = (low: number, high: number): number => {
    if (low >= high) return low;
    const middle = Math.ceil((low + high) / 2);
    return fitsWithin(clipTo(middle), maxChars)
      ? search(middle, high)
      : search(low, middle - 1);
  };

  const clipped = clipTo(search(0, longest));
  return fitsWithin(clipped, maxChars) ? clipped : { ...result, hits: [] };
}

// The tool loop cuts an oversized result mid-string, which leaves JSON neither
// the model nor the citation links can parse, so the result trims itself first.
/** Shape search hits for the model under a size cap: trailing hits go first, then text is clipped. */
export function formatCompanyContextToolResult(
  result: CompanyContextSearchResult,
  maxChars: number,
): CompanyContextToolResult {
  const full: CompanyContextToolResult = {
    hits: result.hits.map((hit) => ({
      key: `${COMPANY_CHUNK_CITATION_KEY_PREFIX}${hit.chunkId}`,
      document: {
        id: hit.documentId,
        title: hit.documentTitle,
        uri: hit.documentUri,
        type: hit.documentType,
      },
      headingPath: hit.headingPath,
      text: hit.content,
    })),
    isRerankApplied: result.isRerankApplied,
  };

  const keptCount =
    Array.from(
      { length: full.hits.length },
      (_, index) => full.hits.length - index,
    ).find((count) =>
      fitsWithin({ ...full, hits: full.hits.slice(0, count) }, maxChars),
    ) ?? Math.min(1, full.hits.length);
  const kept = { ...full, hits: full.hits.slice(0, keptCount) };

  return fitsWithin(kept, maxChars) ? kept : clipTextsEvenly(kept, maxChars);
}
