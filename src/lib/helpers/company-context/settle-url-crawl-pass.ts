import type { UrlCrawlPass, UrlSourceCursor } from "@/lib/schemas";
import type { UrlCrawlSettlement } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SettleUrlCrawlPassInput = {
  cursor: UrlSourceCursor;
  /** The pass that just finished, its frontier empty. */
  pass: UrlCrawlPass;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A page is deleted only when two full passes in a row miss it, so one bad pass (a
// maintenance page, a briefly hostile robots.txt) can't wipe a site. Transient failures never count.
/** Close a crawl pass: the pages to delete and the cursor the next pass starts from. */
export function settleUrlCrawlPass({ cursor, pass }: SettleUrlCrawlPassInput): UrlCrawlSettlement {
  const missingNow = Object.keys(cursor.known).filter(
    (externalId) =>
      !Object.hasOwn(pass.observed, externalId) && !pass.retained.includes(externalId),
  );
  const deletions = missingNow.filter((externalId) => cursor.missingOnce.includes(externalId));
  const missingOnce = missingNow.filter((externalId) => !deletions.includes(externalId));
  const keptExternalIds = [...pass.retained, ...missingOnce];
  const keptKnown = Object.fromEntries(
    Object.entries(cursor.known).filter(([externalId]) => keptExternalIds.includes(externalId)),
  );

  return {
    deletions,
    cursor: {
      version: 1,
      pass: null,
      known: { ...keptKnown, ...pass.observed },
      missingOnce,
    },
  };
}
