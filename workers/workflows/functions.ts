import type { InngestFunction } from "inngest";
import { evaluateAiCollaborationFunction } from "./assessment-evals/evaluate-ai-collaboration";
import { evaluateObservedWorkflowFunction } from "./assessment-evals/evaluate-observed-workflow";
import { evaluateEngineeringProcessFunction } from "./assessment-evals/evaluate-engineering-process";
import { reconcileStuckCodeReviewsFunction } from "./assessment-evals/reconcile-stuck-code-reviews";
import { reviewCodeQualityBatchFunction } from "./assessment-evals/review-code-quality-batch";
import { runEvalsFunction } from "./assessment-evals/run-evals";
import { reconcileAssessmentActivityFunction } from "./assessment-activity/reconcile-activity";
import { finalizeAssessmentRecordingFunction } from "./assessment-recordings/finalize";
import { purgeExpiredRecordingsFunction } from "./assessment-recordings/purge-expired";
import { closeFollowUpSandboxFunction } from "./assessments/close-follow-up-sandbox";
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
import { verifyProfileClaimsFunction } from "./verification/verify-profile-claims";
import { pauseIdleSandboxesFunction } from "./workbench/pause-idle-sandboxes";
import { rollupWorkbenchMetricsFunction } from "./workbench/rollup-metrics";
import { scoreWorkbenchPromptsFunction } from "./workbench/score-prompts";

// /////////////////////////////////////////////
/* Registry */
// /////////////////////////////////////////////

// Flat list of every Inngest function the serve handler registers.
// Add functions here as they are created — one import per function, no globbing.
export const functions: InngestFunction.Any[] = [
  evaluateAiCollaborationFunction,
  evaluateObservedWorkflowFunction,
  reviewCodeQualityBatchFunction,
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
  rollupWorkbenchMetricsFunction,
  scoreWorkbenchPromptsFunction,
];

export { inngest } from "./inngest-client";
