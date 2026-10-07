import { EventSchemas, Inngest } from "inngest";
import {
  INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
  INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE,
  INNGEST_EVENT_ASSESSMENT_EVAL_RUN_FINISHED,
  INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED,
  INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED,
  INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED,
  INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_OPENED,
  INNGEST_EVENT_ASSESSMENT_FREEZE,
  INNGEST_EVENT_ASSESSMENT_PROVISION,
  INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE,
  INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZED,
  INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED,
  INNGEST_EVENT_ASSESSMENT_STARTED,
  INNGEST_EVENT_CAPTURE_ANNOTATION_REQUESTED,
  INNGEST_EVENT_CAPTURE_PROJECTION_REPLAY_REQUESTED,
  INNGEST_EVENT_CAPTURE_SCOPE_APPENDED,
  INNGEST_EVENT_CHUNKS_EMBED,
  INNGEST_EVENT_CLAIMS_EXTRACT,
  INNGEST_EVENT_CLAIMS_VERIFY,
  INNGEST_EVENT_COMPANY_DOCUMENT_INDEX,
  INNGEST_EVENT_COMPANY_DOCUMENT_INGEST,
  INNGEST_EVENT_COMPANY_SOURCE_SYNC,
  INNGEST_EVENT_GITHUB_ACCOUNT_INGEST,
  INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS,
  INNGEST_EVENT_RESUME_PARSE,
} from "@/lib/constants/inngest-events";
import type {
  AssessmentActivityReconcileEvent,
  AssessmentCollaboratorDowngradeEvent,
  AssessmentEvalRunFinishedEvent,
  AssessmentEvalRunRequestedEvent,
  AssessmentEvalsRequestedEvent,
  AssessmentFollowUpClosedEvent,
  AssessmentFollowUpOpenedEvent,
  AssessmentFreezeEvent,
  AssessmentProvisionEvent,
  AssessmentRecordingFinalizeEvent,
  AssessmentRecordingFinalizedEvent,
  AssessmentStartedEvent,
  AssessmentStartWindowOpenedEvent,
  CaptureAnnotationRequestedEvent,
  CaptureProjectionReplayRequestedEvent,
  CaptureScopeAppendedEvent,
  ChunksEmbedEvent,
  ClaimsExtractEvent,
  ClaimsVerifyEvent,
  CompanyDocumentIndexEvent,
  CompanyDocumentIngestEvent,
  CompanySourceSyncEvent,
  GithubAccountIngestEvent,
  GithubWebhookProcessEvent,
  ResumeParseEvent,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// fromRecord, not fromZod: Inngest 3.x reads Zod v3 internals and this repo is on
// v4. Types still derive from src/lib/schemas.ts, so the two cannot drift.
type InngestEvents = {
  [INNGEST_EVENT_GITHUB_ACCOUNT_INGEST]: { data: GithubAccountIngestEvent };
  [INNGEST_EVENT_RESUME_PARSE]: { data: ResumeParseEvent };
  [INNGEST_EVENT_CLAIMS_EXTRACT]: { data: ClaimsExtractEvent };
  [INNGEST_EVENT_CLAIMS_VERIFY]: { data: ClaimsVerifyEvent };
  [INNGEST_EVENT_CHUNKS_EMBED]: { data: ChunksEmbedEvent };
  [INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS]: { data: GithubWebhookProcessEvent };
  [INNGEST_EVENT_ASSESSMENT_PROVISION]: { data: AssessmentProvisionEvent };
  [INNGEST_EVENT_ASSESSMENT_FREEZE]: { data: AssessmentFreezeEvent };
  [INNGEST_EVENT_ASSESSMENT_COLLABORATOR_DOWNGRADE]: {
    data: AssessmentCollaboratorDowngradeEvent;
  };
  [INNGEST_EVENT_ASSESSMENT_STARTED]: { data: AssessmentStartedEvent };
  [INNGEST_EVENT_ASSESSMENT_START_WINDOW_OPENED]: {
    data: AssessmentStartWindowOpenedEvent;
  };
  [INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_OPENED]: {
    data: AssessmentFollowUpOpenedEvent;
  };
  [INNGEST_EVENT_ASSESSMENT_FOLLOW_UP_CLOSED]: {
    data: AssessmentFollowUpClosedEvent;
  };
  [INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZE]: {
    data: AssessmentRecordingFinalizeEvent;
  };
  [INNGEST_EVENT_ASSESSMENT_RECORDING_FINALIZED]: {
    data: AssessmentRecordingFinalizedEvent;
  };
  [INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE]: {
    data: AssessmentActivityReconcileEvent;
  };
  [INNGEST_EVENT_ASSESSMENT_EVALS_REQUESTED]: {
    data: AssessmentEvalsRequestedEvent;
  };
  [INNGEST_EVENT_ASSESSMENT_EVAL_RUN_REQUESTED]: {
    data: AssessmentEvalRunRequestedEvent;
  };
  [INNGEST_EVENT_ASSESSMENT_EVAL_RUN_FINISHED]: {
    data: AssessmentEvalRunFinishedEvent;
  };
  [INNGEST_EVENT_COMPANY_DOCUMENT_INGEST]: {
    data: CompanyDocumentIngestEvent;
  };
  [INNGEST_EVENT_COMPANY_DOCUMENT_INDEX]: {
    data: CompanyDocumentIndexEvent;
  };
  [INNGEST_EVENT_COMPANY_SOURCE_SYNC]: {
    data: CompanySourceSyncEvent;
  };
  [INNGEST_EVENT_CAPTURE_SCOPE_APPENDED]: {
    data: CaptureScopeAppendedEvent;
  };
  [INNGEST_EVENT_CAPTURE_PROJECTION_REPLAY_REQUESTED]: {
    data: CaptureProjectionReplayRequestedEvent;
  };
  [INNGEST_EVENT_CAPTURE_ANNOTATION_REQUESTED]: {
    data: CaptureAnnotationRequestedEvent;
  };
};

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

/**
 * The Inngest client, served by the Hono server at /api/inngest. No error-reporting
 * middleware is wired, so failed runs are visible only in the Inngest dashboard.
 */
export const inngest = new Inngest({
  id: "recruit-me",
  schemas: new EventSchemas().fromRecord<InngestEvents>(),
});
