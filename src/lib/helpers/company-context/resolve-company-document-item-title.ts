import { CompanyDocumentItemOrigin } from "@/lib/enums/company-context";
import type { CompanyDocumentItem } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A row's display name: the picked file's name until the server's document takes over. */
export function resolveCompanyDocumentItemTitle(item: CompanyDocumentItem): string {
  return item.origin === CompanyDocumentItemOrigin.Browser ? item.filename : item.document.title;
}
