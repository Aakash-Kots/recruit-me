import type { ResumeParseStatus } from "@/lib/enums/resume";
import { setResumeParseStatus } from "@/server/services/resume/set-resume-parse-status";
import { toInngestError } from "./to-inngest-error";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MarkParseStatusActivityInput = {
  resumeId: string;
  status: ResumeParseStatus;
  parseError?: string;
  expectedCurrentStatuses?: ResumeParseStatus[];
};

// /////////////////////////////////////////////
/* Activity */
// /////////////////////////////////////////////

/** Move a resume's parse status, reporting whether the guard let it through. */
export async function executeMarkParseStatusActivity(
  input: MarkParseStatusActivityInput,
): Promise<boolean> {
  try {
    return await setResumeParseStatus(input);
  } catch (error) {
    throw toInngestError(error);
  }
}
