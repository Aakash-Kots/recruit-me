import { and, eq, inArray } from "drizzle-orm";
import { RESUME_PARSE_ERROR_LIMIT } from "@/lib/constants/resume";
import { ResumeParseStatus } from "@/lib/enums/resume";
import { db, type DbOrTransaction } from "@/server/db/client";
import { resume } from "@/server/db/schema";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SetResumeParseStatusInput = {
  resumeId: string;
  status: ResumeParseStatus;
  parseError?: string | null;
  /** Guards the transition; the update is a no-op if the row moved on. */
  expectedCurrentStatuses?: ResumeParseStatus[];
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// Errors are truncated because schema-validation messages quote resume contents,
// and this column is readable from the Inngest dashboard.
/** Move a resume's parse status, optionally only from expected prior statuses. */
export async function setResumeParseStatus(
  input: SetResumeParseStatusInput,
): Promise<boolean> {
  const database = input.database ?? db;

  const updated = await database
    .update(resume)
    .set({
      parseStatus: input.status,
      parseError:
        input.parseError?.slice(0, RESUME_PARSE_ERROR_LIMIT) ?? null,
      ...(input.status === ResumeParseStatus.Extracting
        ? { parseStartedAt: new Date() }
        : {}),
    })
    .where(
      and(
        eq(resume.id, input.resumeId),
        ...(input.expectedCurrentStatuses === undefined
          ? []
          : [inArray(resume.parseStatus, input.expectedCurrentStatuses)]),
      ),
    )
    .returning({ id: resume.id });

  return updated.length > 0;
}
