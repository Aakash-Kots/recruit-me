import {
  GITHUB_IMPORT_INGEST_CONCURRENCY_LIMIT,
  GITHUB_IMPORT_INGEST_THROTTLE_LIMIT,
  GITHUB_INGEST_RETRIES,
} from "@/lib/constants/github";
import { INNGEST_EVENT_GITHUB_IMPORTED_ACCOUNT_INGEST } from "@/lib/constants/inngest-events";
import {
  handleIngestAccountFailure,
  runIngestAccountHandler,
} from "./ingest-account-handler";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

// Its own lane so a bulk import's volume cannot queue behind it a new user who
// just signed up and linked GitHub on the signup lane.
/** Ingest one candidate's GitHub account after a bulk import creates it. */
export const ingestImportedGithubAccountFunction = inngest.createFunction(
  {
    id: "github-ingest-imported-account",
    retries: GITHUB_INGEST_RETRIES,
    // Singleton is per-function, so a linked sync and an import sync for the same
    // profile could now run concurrently. In practice a profile is one or the other.
    singleton: { key: "event.data.candidateProfileId", mode: "skip" },
    concurrency: { limit: GITHUB_IMPORT_INGEST_CONCURRENCY_LIMIT },
    throttle: { limit: GITHUB_IMPORT_INGEST_THROTTLE_LIMIT, period: "1m" },
    onFailure: handleIngestAccountFailure,
  },
  { event: INNGEST_EVENT_GITHUB_IMPORTED_ACCOUNT_INGEST },
  runIngestAccountHandler,
);
