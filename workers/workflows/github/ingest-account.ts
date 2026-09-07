import {
  GITHUB_INGEST_CONCURRENCY_LIMIT,
  GITHUB_INGEST_RETRIES,
  GITHUB_INGEST_THROTTLE_LIMIT,
} from "@/lib/constants/github";
import { INNGEST_EVENT_GITHUB_ACCOUNT_INGEST } from "@/lib/constants/inngest-events";
import {
  handleIngestAccountFailure,
  runIngestAccountHandler,
} from "./ingest-account-handler";
import { inngest } from "../inngest-client";

// /////////////////////////////////////////////
/* Workflow */
// /////////////////////////////////////////////

/** Ingest a candidate's GitHub repositories, languages, and authored commits, for a signup or manual resync. */
export const ingestGithubAccountFunction = inngest.createFunction(
  {
    id: "github-ingest-account",
    retries: GITHUB_INGEST_RETRIES,
    // The event id caps resyncs at one per candidate per day, but two sends either
    // side of midnight produce two ids. This is what keeps one run in flight.
    singleton: { key: "event.data.candidateProfileId", mode: "skip" },
    concurrency: { limit: GITHUB_INGEST_CONCURRENCY_LIMIT },
    // Bounds the GraphQL request rate across candidates; concurrency alone bounds
    // parallelism, which is a different thing under a per-minute secondary limit.
    throttle: { limit: GITHUB_INGEST_THROTTLE_LIMIT, period: "1m" },
    onFailure: handleIngestAccountFailure,
  },
  { event: INNGEST_EVENT_GITHUB_ACCOUNT_INGEST },
  runIngestAccountHandler,
);
