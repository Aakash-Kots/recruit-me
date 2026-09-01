import type { InngestFunction } from "inngest";
import { ingestGithubAccountFunction } from "./github/ingest-account";

// /////////////////////////////////////////////
/* Registry */
// /////////////////////////////////////////////

// Flat list of every Inngest function the serve handler registers.
// Add functions here as they are created — one import per function, no globbing.
export const functions: InngestFunction.Any[] = [ingestGithubAccountFunction];

export { inngest } from "./inngest-client";
