import { RESUME_SIGNATURE_SAMPLE_BYTES } from "@/lib/constants/resume";
import {
  ResumeExtractionMethod,
  ResumeFileFormat,
  ResumeParseStatus,
} from "@/lib/enums/resume";
import { ResumeExtractionError } from "@/lib/errors/resume";
import { detectResumeFormat } from "@/lib/helpers/resume/detect-resume-format";
import { findResumeForParse } from "@/server/services/resume/find-resume-for-parse";
import { parseResumeContent } from "@/server/services/resume/parse-resume-content";
import { setResumeParseStatus } from "@/server/services/resume/set-resume-parse-status";
import { storeParsedPayload } from "@/server/services/resume/store-parsed-payload";
import { downloadObject } from "@/server/storage";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ParseStructureActivityInput = {
  resumeId: string;
  isTextUsable: boolean;
};

type ParseStructureActivityResult = {
  experienceCount: number;
  skillCount: number;
  educationCount: number;
  extractionMethod: ResumeExtractionMethod;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Turn a resume into structured content, reading the document when the text fails. */
export async function executeParseStructureActivity(
  input: ParseStructureActivityInput,
): Promise<ParseStructureActivityResult> {
  try {
    await setResumeParseStatus({
      resumeId: input.resumeId,
      status: ResumeParseStatus.Parsing,
    });

    const stored = await findResumeForParse({ resumeId: input.resumeId });

    // Re-downloaded rather than carried from the previous step: bytes serialize
    // to JSON at roughly ten times their size, past the run-wide output cap.
    let document = null;
    if (!input.isTextUsable) {
      const bytes = await downloadObject(stored.storageKey);
      // Only PDFs have a fallback. A docx always carries a real text layer, so
      // unusable text there means a broken file, not an unreadable one.
      const format = detectResumeFormat(
        bytes.subarray(0, RESUME_SIGNATURE_SAMPLE_BYTES),
      );
      if (format !== ResumeFileFormat.Pdf) {
        throw new ResumeExtractionError(
          `${stored.originalFilename} produced no readable text; re-export it as a PDF`,
        );
      }
      document = { filename: stored.originalFilename, bytes };
    }

    const outcome = await parseResumeContent({
      extractedText: input.isTextUsable ? (stored.extractedText ?? "") : null,
      document,
    });

    await storeParsedPayload({
      resumeId: input.resumeId,
      parsed: outcome.parsed,
      extractionMethod: outcome.extractionMethod,
    });

    return {
      experienceCount: outcome.parsed.experiences.length,
      skillCount: outcome.parsed.skills.length,
      educationCount: outcome.parsed.education.length,
      extractionMethod: outcome.extractionMethod,
    };
  } catch (error) {
    throw toInngestError(error);
  }
}
