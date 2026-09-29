import { COMPANY_CHUNK_CONTEXT_PROMPT_VERSION } from "@/lib/constants/company-context";
import type { CompanyDocumentType } from "@/lib/enums/company-context";
import { toSha256Hex } from "@/lib/helpers/common/to-sha256-hex";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyChunkFingerprintInput = {
  title: string;
  documentType: CompanyDocumentType;
  headingPath: string[];
  content: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A JSON array rather than concatenation, so text moving across a field
// boundary still changes the hash.
/** Hash every input the situating line depends on, so an unchanged chunk skips the LLM. */
export function buildCompanyChunkFingerprint({
  title,
  documentType,
  headingPath,
  content,
}: CompanyChunkFingerprintInput): Promise<string> {
  return toSha256Hex(
    JSON.stringify([
      COMPANY_CHUNK_CONTEXT_PROMPT_VERSION,
      title,
      documentType,
      headingPath,
      content,
    ]),
  );
}
