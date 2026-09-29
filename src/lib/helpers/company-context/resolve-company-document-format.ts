import {
  COMPANY_DOCUMENT_CONTENT_TYPE_FORMATS,
  COMPANY_DOCUMENT_EXTENSION_FORMATS,
  COMPANY_DOCUMENT_FORMAT_FILES,
  COMPANY_DOCUMENT_UNTYPED_CONTENT_TYPES,
} from "@/lib/constants/company-context";
import { CompanyDocumentFormatError } from "@/lib/errors/company-context";
import { toBaseMimeType } from "@/lib/helpers/common/to-base-mime-type";
import type { ResolvedCompanyDocumentFormat } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveCompanyDocumentFormatInput = {
  contentType: string;
  originalFilename: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The extension only decides when the browser could not name a type, so a
// declared type is never overruled by a filename.
/** The format an upload is parsed as, and the canonical type and extension stored for it. */
export function resolveCompanyDocumentFormat({
  contentType,
  originalFilename,
}: ResolveCompanyDocumentFormatInput): ResolvedCompanyDocumentFormat {
  const baseContentType = toBaseMimeType(contentType);
  const extension = originalFilename.includes(".")
    ? (originalFilename.split(".").pop() ?? "").toLowerCase()
    : "";
  const format = COMPANY_DOCUMENT_UNTYPED_CONTENT_TYPES.includes(baseContentType)
    ? COMPANY_DOCUMENT_EXTENSION_FORMATS[extension]
    : COMPANY_DOCUMENT_CONTENT_TYPE_FORMATS[baseContentType];
  if (format === undefined) throw new CompanyDocumentFormatError();
  return { format, ...COMPANY_DOCUMENT_FORMAT_FILES[format] };
}
