import { CompanySourceKind } from "@/lib/enums/company-context";
import type { CompanySourceAdapter } from "@/lib/types/company-context";
import { uploadSourceAdapter } from "@/server/services/company-context/sources/upload-source-adapter";
import { urlSourceAdapter } from "@/server/services/company-context/sources/url/url-source-adapter";

// /////////////////////////////////////////////
/* Registry */
// /////////////////////////////////////////////

// Exhaustive by kind, so a new source kind fails to compile until its adapter exists.
/** The adapter behind each source kind. */
export const COMPANY_SOURCE_ADAPTERS: Record<
  CompanySourceKind,
  CompanySourceAdapter
> = {
  [CompanySourceKind.Upload]: uploadSourceAdapter,
  [CompanySourceKind.Url]: urlSourceAdapter,
};
