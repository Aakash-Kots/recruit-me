import { COMPANY_DOCUMENT_EXTENSION_FORMATS } from "@/lib/constants/company-context";
import type { CompanyDocumentFileFormat } from "@/lib/enums/company-context";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Display only: the format a file is parsed as is decided by resolveCompanyDocumentFormat.
/** The format a filename's extension suggests, or null when it names none we read. */
export function readCompanyDocumentFileFormat(
  filename: string,
): CompanyDocumentFileFormat | null {
  if (!filename.includes(".")) return null;
  const extension = (filename.split(".").pop() ?? "").toLowerCase();
  return COMPANY_DOCUMENT_EXTENSION_FORMATS[extension] ?? null;
}
