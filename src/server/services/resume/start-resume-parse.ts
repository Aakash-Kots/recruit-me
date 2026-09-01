import { INNGEST_EVENT_RESUME_PARSE } from "@/lib/constants/inngest-events";
import { RESUME_MAX_BYTES } from "@/lib/constants/resume";
import { ResumeUploadIncompleteError } from "@/lib/errors/resume";
import type { DbOrTransaction } from "@/server/db/client";
import { inngest } from "@/server/inngest";
import { findOwnedResume } from "@/server/services/resume/find-owned-resume";
import { getObjectByteSize } from "@/server/storage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type StartResumeParseInput = {
  resumeId: string;
  userId: string;
  database?: DbOrTransaction;
};

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Verify the uploaded object really landed at its declared size, then queue the
 * parse. Size is re-read from storage because the browser declared the original.
 */
export async function startResumeParse(
  input: StartResumeParseInput,
): Promise<void> {
  const owned = await findOwnedResume({
    resumeId: input.resumeId,
    userId: input.userId,
    database: input.database,
  });

  const storedByteSize = await getObjectByteSize(owned.storageKey);
  if (storedByteSize !== owned.byteSize || storedByteSize > RESUME_MAX_BYTES) {
    throw new ResumeUploadIncompleteError(
      `Uploaded ${storedByteSize} bytes for resume ${owned.id}, expected ${owned.byteSize}`,
    );
  }

  // Keyed on the resume rather than the day: each upload is its own document,
  // and a double-clicked confirm must not enqueue the same parse twice.
  await inngest.send({
    id: `resume-parse-${owned.id}`,
    name: INNGEST_EVENT_RESUME_PARSE,
    data: {
      candidateProfileId: owned.candidateProfileId,
      resumeId: owned.id,
    },
  });
}
