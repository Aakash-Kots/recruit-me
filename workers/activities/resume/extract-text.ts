import { RESUME_SIGNATURE_SAMPLE_BYTES } from "@/lib/constants/resume";
import { ResumeParseStatus } from "@/lib/enums/resume";
import { ResumeDocumentError } from "@/lib/errors/resume";
import { assessExtractedText } from "@/lib/helpers/resume/assess-extracted-text";
import { detectResumeFormat } from "@/lib/helpers/resume/detect-resume-format";
import { extractDocumentText } from "@/server/services/resume/extract-document-text";
import { findResumeForParse } from "@/server/services/resume/find-resume-for-parse";
import { setResumeParseStatus } from "@/server/services/resume/set-resume-parse-status";
import { storeExtractedText } from "@/server/services/resume/store-extracted-text";
import { downloadObject } from "@/server/storage";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ExtractTextActivityInput = {
  resumeId: string;
};

// The text itself is deliberately absent: step output is checkpointed under a
// run-wide cap, and the text is already on the row for the next step to read.
type ExtractTextActivityResult = {
  characterCount: number;
  /** False routes the document to the multimodal reader instead. */
  isTextUsable: boolean;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Download a resume, read its text layer, and score whether it is parseable. */
export async function executeExtractTextActivity(
  input: ExtractTextActivityInput,
): Promise<ExtractTextActivityResult> {
  try {
    await setResumeParseStatus({
      resumeId: input.resumeId,
      status: ResumeParseStatus.Extracting,
    });

    const stored = await findResumeForParse({ resumeId: input.resumeId });
    const bytes = await downloadObject(stored.storageKey);

    // The browser reports content type from the file extension, so this is the
    // first point at which the document's real format is known.
    const format = detectResumeFormat(
      bytes.subarray(0, RESUME_SIGNATURE_SAMPLE_BYTES),
    );
    if (!format) {
      throw new ResumeDocumentError(
        `${stored.originalFilename} is not a PDF or Word document`,
      );
    }

    const extracted = await extractDocumentText({ bytes, format });
    const assessment = assessExtractedText(extracted);

    await storeExtractedText({
      resumeId: input.resumeId,
      extractedText: extracted.text,
      diagnostics: assessment.diagnostics,
    });

    return {
      characterCount: assessment.diagnostics.characterCount,
      isTextUsable: assessment.isUsable,
    };
  } catch (error) {
    throw toInngestError(error);
  }
}
