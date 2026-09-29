import { ASSESSMENT_PROVISION_RETRIES } from "@/lib/constants/assessments";
import { HARNESS_COMMITTED_SETTINGS_VERSION } from "@/lib/constants/harness";
import {
  AssessmentEnvironment,
  AssessmentFormat,
  AssessmentProvisioningOutcome,
  AssessmentProvisioningStep,
} from "@/lib/enums/assessments";
import { INNGEST_EVENT_ASSESSMENT_PROVISION } from "@/lib/constants/inngest-events";
import { buildAssessmentProvisioningSteps } from "@/lib/helpers/assessments/build-assessment-provisioning-steps";
import { executeCreateAssessmentRepositoryActivity } from "../../activities/assessments/create-assessment-repository";
import { executeInviteCandidateCollaboratorActivity } from "../../activities/assessments/invite-candidate-collaborator";
import { executeLoadProvisioningContextActivity } from "../../activities/assessments/load-provisioning-context";
import { executeMarkAssessmentInProgressActivity } from "../../activities/assessments/mark-assessment-in-progress";
import { executeMarkAssessmentReadyActivity } from "../../activities/assessments/mark-assessment-ready";
import { executeMarkProvisioningErrorActivity } from "../../activities/assessments/mark-provisioning-error";
import { executeRecordAssessmentRepositoryActivity } from "../../activities/assessments/record-assessment-repository";
import { executeRecordProvisioningStepActivity } from "../../activities/assessments/record-provisioning-step";
import { executeSettleProvisioningProgressActivity } from "../../activities/assessments/settle-provisioning-progress";
import { executeWriteBriefReadmeActivity } from "../../activities/assessments/write-brief-readme";
import { executeWriteHarnessSettingsActivity } from "../../activities/assessments/write-harness-settings";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

/** Create the private repository for an accepted assessment and open it for work, or for Start. */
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
      await step.run("report-failed", () =>
        executeSettleProvisioningProgressActivity({
          assessmentId,
          outcome: AssessmentProvisioningOutcome.Failed,
        }),
      );
    },
  },
  { event: INNGEST_EVENT_ASSESSMENT_PROVISION },
  async ({ event, step, attempt }) => {
    const { assessmentId } = event.data;

    const context = await step.run("load-context", () =>
      executeLoadProvisioningContextActivity({ assessmentId }),
    );

    // Reported inside each step rather than as steps of their own, so progress
    // costs no extra round trip and a replayed step does not report again.
    const steps = buildAssessmentProvisioningSteps({
      environment: context.environment,
      isTemplated: context.templateRepositoryFullName !== null,
    });
    const reportStep = (activeStep: AssessmentProvisioningStep) =>
      executeRecordProvisioningStepActivity({
        assessmentId,
        steps,
        activeStep,
        attempt,
      });

    const repository = await step.run("create-repository", async () => {
      await reportStep(AssessmentProvisioningStep.CreatingRepository);
      return executeCreateAssessmentRepositoryActivity({ context });
    });

    // Blank repositories only: a templated repo carries its own README, and its
    // baseline is the template head captured at creation.
    const readme = repository.wasTemplated
      ? null
      : await step.run("write-brief", async () => {
          await reportStep(AssessmentProvisioningStep.WritingBrief);
          return executeWriteBriefReadmeActivity({
            context,
            defaultBranch: repository.defaultBranch,
          });
        });

    // Before the invite, so the candidate's first clone already carries capture
    // and the settings commit is the last one before they could push.
    const settings =
      context.environment === AssessmentEnvironment.OwnHarness
        ? await step.run("write-harness-settings", async () => {
            await reportStep(AssessmentProvisioningStep.WritingCaptureSettings);
            return executeWriteHarnessSettingsActivity({
              context,
              defaultBranch: repository.defaultBranch,
            });
          })
        : null;

    await step.run("invite-candidate", async () => {
      await reportStep(AssessmentProvisioningStep.InvitingCandidate);
      await executeInviteCandidateCollaboratorActivity({ context });
    });

    const baselineSha =
      settings?.commitSha ??
      (repository.wasTemplated
        ? repository.baselineSha
        : (readme?.commitSha ?? null));

    await step.run("record-repository", async () => {
      await reportStep(AssessmentProvisioningStep.Finishing);
      await executeRecordAssessmentRepositoryActivity({
        context,
        repository,
        baselineSha,
        captureSettings: settings && {
          sha: settings.commitSha,
          version: HARNESS_COMMITTED_SETTINGS_VERSION,
        },
      });
    });

    // A timed row waits in `ready` for the candidate's Start. A replay after
    // Start never gets here: load-context refuses anything but `accepted`.
    if (context.format === AssessmentFormat.Timed) {
      await step.run("mark-ready", () =>
        executeMarkAssessmentReadyActivity({ assessmentId }),
      );
    } else {
      await step.run("mark-in-progress", () =>
        executeMarkAssessmentInProgressActivity({ assessmentId }),
      );
    }

    await step.run("report-succeeded", () =>
      executeSettleProvisioningProgressActivity({
        assessmentId,
        outcome: AssessmentProvisioningOutcome.Succeeded,
      }),
    );

    return {
      githubRepoId: repository.githubRepoId,
      fullName: repository.fullName,
      wasTemplated: repository.wasTemplated,
    };
  },
);
