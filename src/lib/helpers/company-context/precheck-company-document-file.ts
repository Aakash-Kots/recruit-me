import {
  COMPANY_DOCUMENT_MAX_BYTES,
  COMPANY_DOCUMENT_MAX_MEGABYTES,
} from "@/lib/constants/company-context";
import { CompanyDocumentFormatError } from "@/lib/errors/company-context";
import { resolveCompanyDocumentFormat } from "@/lib/helpers/company-context/resolve-company-document-format";
import type { CompanyDocumentFilePrecheck } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Mirrors the server's checks so a doomed file never costs a ticket.
/** Whether a picked file may be uploaded, and the content type to send it as. */
export function precheckCompanyDocumentFile(file: File): CompanyDocumentFilePrecheck {
  if (file.size === 0) {
    return { isAccepted: false, errorMessage: "This file is empty" };
  }
  if (file.size > COMPANY_DOCUMENT_MAX_BYTES) {
    return {
      isAccepted: false,
      errorMessage: `Documents must be under ${COMPANY_DOCUMENT_MAX_MEGABYTES} MB`,
    };
  }
  try {
    const resolved = resolveCompanyDocumentFormat({
      contentType: file.type,
      originalFilename: file.name,
    });
    return { isAccepted: true, canonicalContentType: resolved.contentType };
  } catch (error) {
    if (error instanceof CompanyDocumentFormatError) {
      return { isAccepted: false, errorMessage: error.message };
    }
    throw error;
  }
}
