import { EventSchemas, Inngest } from "inngest";
import {
  INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE,
  INNGEST_EVENT_ASSESSMENT_FREEZE,
  INNGEST_EVENT_ASSESSMENT_PROVISION,
  INNGEST_EVENT_CHUNKS_EMBED,
  INNGEST_EVENT_CLAIMS_EXTRACT,
  INNGEST_EVENT_CLAIMS_VERIFY,
  INNGEST_EVENT_GITHUB_ACCOUNT_INGEST,
  INNGEST_EVENT_GITHUB_IMPORTED_ACCOUNT_INGEST,
  INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS,
  INNGEST_EVENT_IMPORTS_BATCH_RUN,
  INNGEST_EVENT_RESUME_PARSE,
} from "@/lib/constants/inngest-events";
import type {
  AssessmentActivityReconcileEvent,
  AssessmentFreezeEvent,
  AssessmentProvisionEvent,
  ChunksEmbedEvent,
  ClaimsExtractEvent,
  ClaimsVerifyEvent,
  GithubAccountIngestEvent,
  GithubWebhookProcessEvent,
  ImportsBatchRunEvent,
  ResumeParseEvent,
} from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// fromRecord, not fromZod: Inngest 3.x reads Zod v3 internals and this repo is on
// v4. Types still derive from src/lib/schemas.ts, so the two cannot drift.
type InngestEvents = {
  [INNGEST_EVENT_GITHUB_ACCOUNT_INGEST]: { data: GithubAccountIngestEvent };
  // Same payload shape as account.ingest: an import outcome is just another
  // reason to ingest one candidate's account, so it reuses the schema.
  [INNGEST_EVENT_GITHUB_IMPORTED_ACCOUNT_INGEST]: {
    data: GithubAccountIngestEvent;
  };
  [INNGEST_EVENT_RESUME_PARSE]: { data: ResumeParseEvent };
  [INNGEST_EVENT_CLAIMS_EXTRACT]: { data: ClaimsExtractEvent };
  [INNGEST_EVENT_CLAIMS_VERIFY]: { data: ClaimsVerifyEvent };
  [INNGEST_EVENT_CHUNKS_EMBED]: { data: ChunksEmbedEvent };
  [INNGEST_EVENT_GITHUB_WEBHOOK_PROCESS]: { data: GithubWebhookProcessEvent };
  [INNGEST_EVENT_IMPORTS_BATCH_RUN]: { data: ImportsBatchRunEvent };
  [INNGEST_EVENT_ASSESSMENT_PROVISION]: { data: AssessmentProvisionEvent };
  [INNGEST_EVENT_ASSESSMENT_FREEZE]: { data: AssessmentFreezeEvent };
  [INNGEST_EVENT_ASSESSMENT_ACTIVITY_RECONCILE]: {
    data: AssessmentActivityReconcileEvent;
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
