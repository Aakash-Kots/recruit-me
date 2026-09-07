import {
  CLAIMS_EXTRACT_CONCURRENCY_LIMIT,
  CLAIMS_EXTRACT_RETRIES,
} from "@/lib/constants/claims";
import {
  INNGEST_EVENT_CHUNKS_EMBED,
  INNGEST_EVENT_CLAIMS_EXTRACT,
  INNGEST_EVENT_CLAIMS_VERIFY,
} from "@/lib/constants/inngest-events";
import { batchExperiencesForClaimExtraction } from "@/lib/helpers/claims/batch-experiences-for-claim-extraction";
import { executeBeginClaimExtractionActivity } from "../../activities/claims/begin-claim-extraction";
import { executeDropUnassertedClaimsActivity } from "../../activities/claims/drop-unasserted-claims";
import { executeExtractExperienceClaimsActivity } from "../../activities/claims/extract-experience-claims";
import { executeExtractSkillClaimsActivity } from "../../activities/claims/extract-skill-claims";
import { executeLoadResumeExperiencesActivity } from "../../activities/claims/load-resume-experiences";
import { executeMarkClaimsExtractedActivity } from "../../activities/claims/mark-claims-extracted";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

/** Decompose a parsed resume into atomic, individually checkable claims. */
export const extractProfileClaimsFunction = inngest.createFunction(
  {
    id: "claims-extract-profile",
    retries: CLAIMS_EXTRACT_RETRIES,
    // Serialized per candidate so two resumes never write claims at once, and
    // capped globally because every batch is a high-reasoning completion.
    concurrency: [
      { key: "event.data.candidateProfileId", limit: 1 },
      { limit: CLAIMS_EXTRACT_CONCURRENCY_LIMIT },
    ],
    // The supersession guards would reject a stale run's writes anyway; this
    // stops it before paying for completions that would then be discarded.
    cancelOn: [
      {
        event: INNGEST_EVENT_CLAIMS_EXTRACT,
        match: "data.candidateProfileId",
      },
    ],
    onFailure: async ({ event, step }) => {
      const { resumeId } = event.data.event.data;
      await step.run("mark-failed", () =>
        executeMarkClaimsExtractedActivity({
          resumeId,
          extractError: event.data.error.message,
        }),
      );
    },
  },
  { event: INNGEST_EVENT_CLAIMS_EXTRACT },
  async ({ event, step }) => {
    const { candidateProfileId, resumeId, scopedExperienceIds, includeSkillClaims } =
      event.data;

    // Memoized, so every retry re-asserts under the same generation and the
    // closing sweep does not mistake an earlier attempt's rows for stale ones.
    const { extractionRunId } = await step.run("begin-extraction", () =>
      executeBeginClaimExtractionActivity({ resumeId }),
    );

    const loaded = await step.run("load-experiences", () =>
      executeLoadResumeExperiencesActivity({ resumeId }),
    );

    // A revision re-extracts only the experiences it changed; a full parse passes
    // null for every experience. Intersecting with the loaded ids keeps a stale
    // scoped id from widening the run beyond rows this resume actually owns.
    const scopedIds = scopedExperienceIds
      ? loaded.experienceIds.filter((id) => scopedExperienceIds.includes(id))
      : loaded.experienceIds;

    // A pure function of a memoized step output, which is what makes the fan-out
    // replay-safe. Step ids key on an experience id, never a shifting position.
    const batches = batchExperiencesForClaimExtraction(scopedIds).flatMap(
      (experienceIds) => {
        const [first] = experienceIds;
        return first ? [{ stepKey: first, experienceIds }] : [];
      },
    );

    const [experienceResults, skills] = await Promise.all([
      Promise.all(
        batches.map((batch) =>
          step.run(`extract-claims-${batch.stepKey}`, () =>
            executeExtractExperienceClaimsActivity({
              candidateProfileId,
              resumeId,
              extractionRunId,
              experienceIds: batch.experienceIds,
            }),
          ),
        ),
      ),
      // Skipped when a revision left the skill set untouched: the preserved skill
      // claims already carry verdicts, so re-adjudicating them is wasted spend.
      includeSkillClaims
        ? step.run("extract-skill-claims", () =>
            executeExtractSkillClaimsActivity({
              candidateProfileId,
              resumeId,
              extractionRunId,
            }),
          )
        : Promise.resolve({ claimCount: 0 }),
    ]);

    // Last rather than first, so a run that dies mid-flight leaves the previous
    // claims and their verdicts intact instead of leaving the candidate with none.
    // Unconditional: an empty run is exactly when a claim the last extraction
    // asserted and this one dropped still needs sweeping.
    const sweptClaimCount = await step.run("drop-unasserted-claims", () =>
      executeDropUnassertedClaimsActivity({
        candidateProfileId,
        resumeId,
        extractionRunId,
      }),
    );

    await step.run("mark-claims-extracted", () =>
      executeMarkClaimsExtractedActivity({ resumeId }),
    );

    // Keyed on the triggering event rather than the candidate plus a version: a
    // constant key would dedupe for Inngest's whole 24-hour window, silently
    // dropping the verification of claims extracted hours after a GitHub sync.
    await step.sendEvent("trigger-verification", [
      {
        id: `claims-verify-${candidateProfileId}-${event.id}`,
        name: INNGEST_EVENT_CLAIMS_VERIFY,
        data: { candidateProfileId },
      },
      // parse-document fans this out beside extraction, so that run sees a
      // partial claim set. Re-sent here, where the set is final; the function is
      // serialized per candidate and re-embeds only text that actually moved.
      {
        id: `chunks-embed-${candidateProfileId}-${event.id}`,
        name: INNGEST_EVENT_CHUNKS_EMBED,
        data: { candidateProfileId },
      },
    ]);

    return {
      batchCount: batches.length,
      experienceClaimCount: experienceResults.reduce(
        (total, result) => total + result.claimCount,
        0,
      ),
      skillClaimCount: skills.claimCount,
      sweptClaimCount,
      droppedClaimCount: experienceResults.reduce(
        (total, result) => total + result.droppedCount,
        0,
      ),
    };
  },
);
