import type { InngestFunction } from "inngest";
import { evaluateAiCollaborationFunction } from "./assessment-evals/evaluate-ai-collaboration";
import { evaluateEngineeringProcessFunction } from "./assessment-evals/evaluate-engineering-process";
import { reconcileStuckCodeReviewsFunction } from "./assessment-evals/reconcile-stuck-code-reviews";
import { reviewCodeBatchFunction } from "./assessment-evals/review-code-batch";
import { runEvalsFunction } from "./assessment-evals/run-evals";
import { reconcileAssessmentActivityFunction } from "./assessment-activity/reconcile-activity";
import { finalizeAssessmentRecordingFunction } from "./assessment-recordings/finalize";
import { purgeExpiredRecordingsFunction } from "./assessment-recordings/purge-expired";
import { closeFollowUpSandboxFunction } from "./assessments/close-follow-up-sandbox";
import { projectCaptureScopeFunction } from "./capture/project-scope";
import { replayCaptureProjectionFunction } from "./capture/replay-projection";
import { captureAnnotationLabelFunction } from "./capture-annotations/label";
import { downgradeAssessmentCollaboratorFunction } from "./assessments/downgrade-collaborator";
import { enforceAssessmentDeadlineFunction } from "./assessments/enforce-deadline";
import { expireUnstartedAssessmentFunction } from "./assessments/expire-unstarted";
import { freezeAssessmentRepositoryFunction } from "./assessments/freeze-repository";
import { provisionAssessmentRepositoryFunction } from "./assessments/provision-repository";
import { runFollowUpWindowFunction } from "./assessments/run-follow-up-window";
import { embedProfileChunksFunction } from "./chunks/embed-profile";
import { extractProfileClaimsFunction } from "./claims/extract-profile-claims";
import { indexCompanyDocumentFunction } from "./company-context/index-document";
import { ingestCompanyDocumentFunction } from "./company-context/ingest-document";
import { scheduleCompanySourcesFunction } from "./company-context/schedule-sources";
import { syncCompanySourceFunction } from "./company-context/sync-source";
import { ingestGithubAccountFunction } from "./github/ingest-account";
import { processGithubWebhookDeliveryFunction } from "./github/process-webhook-delivery";
import { parseResumeDocumentFunction } from "./resume/parse-document";
import { sessionRecordBuildFunction } from "./session-record/build";
import { verifyProfileClaimsFunction } from "./verification/verify-profile-claims";
import { pauseIdleSandboxesFunction } from "./workbench/pause-idle-sandboxes";
import { rollupActivityMetricsFunction } from "./workbench/rollup-activity-metrics";

// /////////////////////////////////////////////
/* Registry */
// /////////////////////////////////////////////

// Flat list of every Inngest function the serve handler registers.
// Add functions here as they are created — one import per function, no globbing.
export const functions: InngestFunction.Any[] = [
  evaluateAiCollaborationFunction,
  reviewCodeBatchFunction,
  reconcileStuckCodeReviewsFunction,
  evaluateEngineeringProcessFunction,
  runEvalsFunction,
  reconcileAssessmentActivityFunction,
  finalizeAssessmentRecordingFunction,
  purgeExpiredRecordingsFunction,
  closeFollowUpSandboxFunction,
  downgradeAssessmentCollaboratorFunction,
  enforceAssessmentDeadlineFunction,
  expireUnstartedAssessmentFunction,
  freezeAssessmentRepositoryFunction,
  provisionAssessmentRepositoryFunction,
  runFollowUpWindowFunction,
  projectCaptureScopeFunction,
  replayCaptureProjectionFunction,
  sessionRecordBuildFunction,
  captureAnnotationLabelFunction,
  embedProfileChunksFunction,
  extractProfileClaimsFunction,
  indexCompanyDocumentFunction,
  ingestCompanyDocumentFunction,
  scheduleCompanySourcesFunction,
  syncCompanySourceFunction,
  ingestGithubAccountFunction,
  processGithubWebhookDeliveryFunction,
  parseResumeDocumentFunction,
  verifyProfileClaimsFunction,
  pauseIdleSandboxesFunction,
  rollupActivityMetricsFunction,
];

export { inngest } from "./inngest-client";
