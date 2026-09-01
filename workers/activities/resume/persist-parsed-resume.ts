import { ResumeParseStateError } from "@/lib/errors/resume";
import type { StoredResumeCounts } from "@/lib/types/resume";
import { findResumeForParse } from "@/server/services/resume/find-resume-for-parse";
import { storeParsedResume } from "@/server/services/resume/store-parsed-resume";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PersistParsedResumeActivityInput = {
  resumeId: string;
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

// The payload is re-read rather than passed in, so a retry after a connection
// reset costs a transaction rather than another paid completion.
/** Write a resume's parsed rows and make it the candidate's live resume. */
export async function executePersistParsedResumeActivity(
  input: PersistParsedResumeActivityInput,
): Promise<StoredResumeCounts> {
  try {
    const stored = await findResumeForParse({ resumeId: input.resumeId });
    if (!stored.parsedPayload) {
      throw new ResumeParseStateError(
        `Resume ${input.resumeId} has no parsed payload to persist`,
      );
    }

    return await storeParsedResume({
      resumeId: stored.id,
      candidateProfileId: stored.candidateProfileId,
      parsed: stored.parsedPayload,
    });
  } catch (error) {
    throw toInngestError(error);
  }
}
