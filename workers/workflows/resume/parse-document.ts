import {
  INNGEST_EVENT_CHUNKS_EMBED,
  INNGEST_EVENT_CLAIMS_EXTRACT,
  INNGEST_EVENT_RESUME_PARSE,
} from "@/lib/constants/inngest-events";
import {
  RESUME_PARSE_CONCURRENCY_LIMIT,
  RESUME_PARSE_RETRIES,
} from "@/lib/constants/resume";
import { ResumeParseStatus } from "@/lib/enums/resume";
import { executeExtractTextActivity } from "../../activities/resume/extract-text";
import { executeMarkParseStatusActivity } from "../../activities/resume/mark-parse-status";
import { executeParseStructureActivity } from "../../activities/resume/parse-structure";
import { executePersistParsedResumeActivity } from "../../activities/resume/persist-parsed-resume";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

/** Read an uploaded resume and store its experiences, skills, and education. */
export const parseResumeDocumentFunction = inngest.createFunction(
  {
    id: "resume-parse-document",
    retries: RESUME_PARSE_RETRIES,
    // Serialized per candidate rather than made a singleton: "skip" would drop
    // the newer of two uploads, and the newer one is the one that matters.
    concurrency: [
      { key: "event.data.candidateProfileId", limit: 1 },
      { limit: RESUME_PARSE_CONCURRENCY_LIMIT },
    ],
    onFailure: async ({ event, step }) => {
      const { resumeId } = event.data.event.data;
      await step.run("mark-failed", () =>
        executeMarkParseStatusActivity({
          resumeId,
          status: ResumeParseStatus.Failed,
          parseError: event.data.error.message,
          // Only a run still in progress may be failed: the handler has its own
          // retries, so a late failure could downgrade a resume that has parsed.
          expectedCurrentStatuses: [
            ResumeParseStatus.Pending,
            ResumeParseStatus.Extracting,
            ResumeParseStatus.Parsing,
          ],
        }),
      );
    },
  },
  { event: INNGEST_EVENT_RESUME_PARSE },
  async ({ event, step }) => {
    const { candidateProfileId, resumeId } = event.data;

    const extraction = await step.run("extract-text", () =>
      executeExtractTextActivity({ resumeId }),
    );

    const structure = await step.run("parse-structure", () =>
      executeParseStructureActivity({
        resumeId,
        isTextUsable: extraction.isTextUsable,
      }),
    );

    const stored = await step.run("persist-parsed-resume", () =>
      executePersistParsedResumeActivity({ resumeId }),
    );

    // Verification now comes from extraction, which has to run first. Embedding
    // stays here so a failed extraction cannot also leave a profile unsearchable.
    // Keyed on the triggering event, not the candidate: two distinct parses must
    // both run, and only a retried tail of this one collapses onto a single send.
    await step.sendEvent("trigger-downstream", [
      {
        id: `claims-extract-${resumeId}-${event.id}`,
        name: INNGEST_EVENT_CLAIMS_EXTRACT,
        // A first parse has no prior claims to preserve, so it extracts every
        // experience and the full skill set.
        data: {
          candidateProfileId,
          resumeId,
          scopedExperienceIds: null,
          // False when the parse found no skills at all: the step would load an
          // empty set and assert nothing.
          includeSkillClaims: stored.skillCount > 0,
        },
      },
      {
        id: `chunks-embed-${candidateProfileId}-${event.id}`,
        name: INNGEST_EVENT_CHUNKS_EMBED,
        data: { candidateProfileId },
      },
    ]);

    return {
      characterCount: extraction.characterCount,
      extractionMethod: structure.extractionMethod,
      experienceCount: stored.experienceCount,
      skillCount: stored.skillCount,
      educationCount: stored.educationCount,
    };
  },
);
