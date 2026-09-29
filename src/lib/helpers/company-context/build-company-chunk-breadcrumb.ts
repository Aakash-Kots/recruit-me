import { COMPANY_CHUNK_BREADCRUMB_SEPARATOR } from "@/lib/constants/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyChunkBreadcrumbInput = {
  title: string;
  headingPath: string[];
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Where a chunk sits, as the document title followed by its headings. */
export function buildCompanyChunkBreadcrumb({
  title,
  headingPath,
}: CompanyChunkBreadcrumbInput): string {
  return [title, ...headingPath]
    .filter((part) => part.trim().length > 0)
    .join(COMPANY_CHUNK_BREADCRUMB_SEPARATOR);
}
