import type { InngestFunction } from "inngest";
import { ingestGithubAccountFunction } from "./github/ingest-account";
import { parseResumeDocumentFunction } from "./resume/parse-document";

// /////////////////////////////////////////////
/* Registry */
// /////////////////////////////////////////////

// Flat list of every Inngest function the serve handler registers.
// Add functions here as they are created — one import per function, no globbing.
export const functions: InngestFunction.Any[] = [
  ingestGithubAccountFunction,
  parseResumeDocumentFunction,
];

export { inngest } from "./inngest-client";
