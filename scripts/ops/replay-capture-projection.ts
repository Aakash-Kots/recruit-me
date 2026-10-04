// Re-projects every capture scope never projected or projected by an older
// projector, through the replay function on Inngest. Safe to rerun: a caught-up
// scope is not listed, and a second request while one walks is dropped.
// Pass --dry-run to print how many scopes are stale without sending.
import { parseArgs } from "node:util";
import { env } from "@/env";
import { INNGEST_EVENT_CAPTURE_PROJECTION_REPLAY_REQUESTED } from "@/lib/constants/inngest-events";
import { inngest } from "@/server/inngest";
import { listStaleCaptureScopes } from "@/server/services/capture/list-stale-capture-scopes";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

async function countStaleCaptureScopes(): Promise<number> {
  let afterScopeId: string | null = null;
  let staleCount = 0;
  do {
    const page = await listStaleCaptureScopes({ afterScopeId });
    staleCount += page.scopeIds.length;
    afterScopeId = page.nextCursor;
  } while (afterScopeId !== null);
  return staleCount;
}

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

const { values } = parseArgs({
  options: { "dry-run": { type: "boolean" } },
  strict: true,
});

if (values["dry-run"] === true) {
  console.log(
    `${await countStaleCaptureScopes()} capture scopes are stale. Dry run: nothing sent.`,
  );
  process.exit(0);
}

// The Inngest client sends to the cloud unless told about a dev server, and a
// bare shell has neither the dev server URL nor a production event key.
if (
  process.env.INNGEST_DEV === undefined &&
  env.INNGEST_EVENT_KEY === undefined
) {
  console.warn(
    "Neither INNGEST_DEV nor INNGEST_EVENT_KEY is set. For a local stack, run with INNGEST_DEV=<dev server url>.",
  );
}

await inngest.send({
  name: INNGEST_EVENT_CAPTURE_PROJECTION_REPLAY_REQUESTED,
  data: {},
});
console.log(
  "Replay requested. Watch capture-replay-projection on the Inngest dashboard.",
);

process.exit(0);
