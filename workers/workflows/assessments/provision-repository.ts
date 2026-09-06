import { ASSESSMENT_PROVISION_RETRIES } from "@/lib/constants/assessments";
import { INNGEST_EVENT_ASSESSMENT_PROVISION } from "@/lib/constants/inngest-events";
import { executeCreateAssessmentRepositoryActivity } from "../../activities/assessments/create-assessment-repository";
import { executeInviteCandidateCollaboratorActivity } from "../../activities/assessments/invite-candidate-collaborator";
import { executeLoadProvisioningContextActivity } from "../../activities/assessments/load-provisioning-context";
import { executeMarkAssessmentInProgressActivity } from "../../activities/assessments/mark-assessment-in-progress";
import { executeMarkProvisioningErrorActivity } from "../../activities/assessments/mark-provisioning-error";
import { executeRecordAssessmentRepositoryActivity } from "../../activities/assessments/record-assessment-repository";
import { executeWriteBriefReadmeActivity } from "../../activities/assessments/write-brief-readme";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

/** Create the private repository for an accepted assessment and open it for work. */
export const provisionAssessmentRepositoryFunction = inngest.createFunction(
  {
    id: "assessments-provision-repository",
    retries: ASSESSMENT_PROVISION_RETRIES,
    // One repository per assessment: a second accept-triggered send while a run is
    // in flight is dropped rather than racing it into a duplicate repository.
    singleton: { key: "event.data.assessmentId", mode: "skip" },
    onFailure: async ({ event, step }) => {
      const { assessmentId } = event.data.event.data;
      await step.run("record-error", () =>
        executeMarkProvisioningErrorActivity({
          assessmentId,
          provisioningError: event.data.error.message,
        }),
      );
    },
  },
  { event: INNGEST_EVENT_ASSESSMENT_PROVISION },
  async ({ event, step }) => {
    const { assessmentId } = event.data;

    const context = await step.run("load-context", () =>
      executeLoadProvisioningContextActivity({ assessmentId }),
    );

    const repository = await step.run("create-repository", () =>
      executeCreateAssessmentRepositoryActivity({ context }),
    );

    // Blank repositories only: a templated repo carries its own README, and its
    // baseline is the template head captured at creation.
    const readme = repository.wasTemplated
      ? null
      : await step.run("write-brief", () =>
          executeWriteBriefReadmeActivity({
            context,
            defaultBranch: repository.defaultBranch,
          }),
        );

    await step.run("invite-candidate", () =>
      executeInviteCandidateCollaboratorActivity({ context }),
    );

    const baselineSha = repository.wasTemplated
      ? repository.baselineSha
      : (readme?.commitSha ?? null);

    await step.run("record-repository", () =>
      executeRecordAssessmentRepositoryActivity({
        context,
        repository,
        baselineSha,
      }),
    );

    await step.run("mark-in-progress", () =>
      executeMarkAssessmentInProgressActivity({ assessmentId }),
    );

    return {
      githubRepoId: repository.githubRepoId,
      fullName: repository.fullName,
      wasTemplated: repository.wasTemplated,
    };
  },
);
