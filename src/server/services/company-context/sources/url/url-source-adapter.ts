import { SourceSyncMode } from "@/lib/enums/company-context";
import type { CompanySourceAdapter } from "@/lib/types/company-context";
import { fetchUrlSourceDocument } from "@/server/services/company-context/sources/url/fetch-url-source-document";
import { listUrlSourceChanges } from "@/server/services/company-context/sources/url/list-url-source-changes";

// /////////////////////////////////////////////
/* Adapter */
// /////////////////////////////////////////////

/** How URL sources produce documents: a bounded crawl, pulled a slice at a time. */
export const urlSourceAdapter: CompanySourceAdapter = {
  mode: SourceSyncMode.Pull,
  listChanges: listUrlSourceChanges,
  fetchDocument: fetchUrlSourceDocument,
};
