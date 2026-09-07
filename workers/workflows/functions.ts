import type { InngestFunction } from "inngest";
import { embedProfileChunksFunction } from "./chunks/embed-profile";
import { extractProfileClaimsFunction } from "./claims/extract-profile-claims";
import { ingestGithubAccountFunction } from "./github/ingest-account";
import { processGithubWebhookDeliveryFunction } from "./github/process-webhook-delivery";
import { runImportBatchFunction } from "./imports/run-import-batch";
import { parseResumeDocumentFunction } from "./resume/parse-document";
import { verifyProfileClaimsFunction } from "./verification/verify-profile-claims";

// /////////////////////////////////////////////
/* Registry */
// /////////////////////////////////////////////

// Flat list of every Inngest function the serve handler registers.
// Add functions here as they are created — one import per function, no globbing.
export const functions: InngestFunction.Any[] = [
  embedProfileChunksFunction,
  extractProfileClaimsFunction,
  ingestGithubAccountFunction,
  processGithubWebhookDeliveryFunction,
  runImportBatchFunction,
  parseResumeDocumentFunction,
  verifyProfileClaimsFunction,
];

export { inngest } from "./inngest-client";
