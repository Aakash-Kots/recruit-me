import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { RateLimiterMemory } from "rate-limiter-flexible";
import {
  HARNESS_HOST_HEADER,
  HARNESS_SNAPSHOT_BODY_LIMIT_BYTES,
  HARNESS_SNAPSHOT_MISSING_BODY_LIMIT_BYTES,
  HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION,
  HARNESS_TELEMETRY_RATE_LIMIT_PER_MINUTE,
  HARNESS_TRANSCRIPT_BODY_LIMIT_BYTES,
  HOOK_BODY_LIMIT_BYTES,
  UNRECORDED_PROMPT_BLOCK_REASON,
} from "@/lib/constants/harness";
import {
  ClaudeHookDecision,
  HarnessHookHost,
  HarnessHookTransport,
  HarnessRouteSegment,
  HarnessTokenPurpose,
} from "@/lib/enums/harness";
import { HarnessNotConnectableError } from "@/lib/errors/harness";
import { detectHookProvider } from "@/lib/helpers/harness/detect-hook-provider";
import { shouldGateUnrecordedPrompt } from "@/lib/helpers/harness/should-gate-unrecorded-prompt";
import {
  claudeHookEventSchema,
  claudeHookSetupQuerySchema,
  harnessIdentityQuerySchema,
  harnessSetupExchangeSchema,
  harnessSnapshotMissingSchema,
  harnessSnapshotUploadSchema,
  harnessTelemetryBatchSchema,
  harnessTranscriptUploadSchema,
  type HarnessIdentity,
} from "@/lib/schemas";
import type { HarnessPushGrant } from "@/lib/types/harness";
import type { SessionEventIngestResult } from "@/lib/types/workbench";
import { env } from "@/env";
import { isWorkSessionRecordingLive } from "@/server/cache/work-session-recording-live";
import { exchangeHarnessSetupToken } from "@/server/services/harness/exchange-harness-setup-token";
import { captureClaudeHookEvent } from "@/server/services/capture/capture-claude-hook-event";
import { captureExtensionBatch } from "@/server/services/capture/capture-extension-batch";
import { captureSnapshotWindow } from "@/server/services/capture/capture-snapshot-window";
import { captureTranscriptRange } from "@/server/services/capture/capture-transcript-range";
import { findMissingFileVersions } from "@/server/services/capture/find-missing-file-versions";
import { ingestClaudeHookEvent } from "@/server/services/harness/ingest-claude-hook-event";
import { loadHarnessIdentity } from "@/server/services/harness/load-harness-identity";
import { verifyHarnessSetupToken } from "@/server/services/harness/verify-harness-setup-token";
import { rateLimitByAssessment } from "../lib/helpers/api/rate-limit-by-assessment";
import { logRejectedIngests } from "../lib/helpers/harness/log-rejected-ingests";
import { renderClaudeSetupScript } from "../lib/helpers/harness/render-claude-setup-script";
import { toHarnessErrorResponse } from "../lib/helpers/api/to-harness-error-response";
import {
  harnessAuthMiddleware,
  type HarnessAuthEnv,
} from "../middleware/harness-auth";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The same ceiling the daemon uses: two hundred events of the largest stored
// payload, so a full extension batch always parses.
const TELEMETRY_BODY_LIMIT_BYTES = 2 * 1024 * 1024;

// One second short of a minute so the window is a rolling per-minute rate; a
// hook posts one request per tool call, far chattier than the batched daemon.
const RATE_LIMIT_WINDOW_SECONDS = 60;

// In memory rather than Redis: the limit stops a runaway hook loop, it does not
// meter, and each Hono process rate-limits the assessments that reach it.
const harnessTelemetryRateLimiter = new RateLimiterMemory({
  keyPrefix: "harness-telemetry",
  points: HARNESS_TELEMETRY_RATE_LIMIT_PER_MINUTE,
  duration: RATE_LIMIT_WINDOW_SECONDS,
});

// A separate budget from telemetry so a batched daemon and a chatty hook client
// never contend, even though the per-minute ceiling is the same.
const harnessHookRateLimiter = new RateLimiterMemory({
  keyPrefix: "harness-hooks",
  points: HARNESS_TELEMETRY_RATE_LIMIT_PER_MINUTE,
  duration: RATE_LIMIT_WINDOW_SECONDS,
});

// The extension polls /me once per flush, so the same per-minute ceiling on its
// own budget is generous; the limit only bounds a wedged extension re-polling.
const harnessIdentityRateLimiter = new RateLimiterMemory({
  keyPrefix: "harness-identity",
  points: HARNESS_TELEMETRY_RATE_LIMIT_PER_MINUTE,
  duration: RATE_LIMIT_WINDOW_SECONDS,
});

// /////////////////////////////////////////////
/* Routes */
// /////////////////////////////////////////////

// requestLogger logs only method, path and status on 4xx/5xx and never a body:
// a checked invariant here because a hook body carries the candidate's prompts.
// Auth is per-route, not `.use("*")`: the setup routes carry their token in the
// query or body and must stay reachable before a push token exists.
/** The API a candidate's own harness pushes telemetry and Claude Code hooks to. */
export const harnessRoutes = new Hono<HarnessAuthEnv>()
  .post(
    "/telemetry",
    harnessAuthMiddleware,
    bodyLimit({ maxSize: TELEMETRY_BODY_LIMIT_BYTES }),
    rateLimitByAssessment({
      limiter: harnessTelemetryRateLimiter,
      message: "Too many telemetry batches.",
    }),
    zValidator("json", harnessTelemetryBatchSchema),
    async (c) => {
      const receivedAt = new Date();
      const outcomes = await Promise.allSettled([
        captureExtensionBatch({
          harness: c.get("harness"),
          batch: c.req.valid("json"),
          receivedAt,
        }),
      ]);
      logRejectedIngests(outcomes);
      const [outcome] = outcomes;
      if (outcome?.status !== "fulfilled") return c.json({}, 500);
      return c.json<{ data: SessionEventIngestResult }>(
        { data: outcome.value },
        200,
      );
    },
  )
  .get(
    "/me",
    harnessAuthMiddleware,
    rateLimitByAssessment({
      limiter: harnessIdentityRateLimiter,
      message: "Too many identity checks.",
    }),
    zValidator("query", harnessIdentityQuerySchema),
    async (c) => {
      const { assessmentId } = c.get("harness");
      const { cwd } = c.req.valid("query");

      try {
        const identity = await loadHarnessIdentity({ assessmentId, cwd });
        return c.json<{ data: HarnessIdentity }>({ data: identity }, 200);
      } catch (error) {
        return toHarnessErrorResponse(c, error);
      }
    },
  )
  .post(
    `/hooks/${HarnessRouteSegment.ClaudeCode}`,
    harnessAuthMiddleware,
    bodyLimit({ maxSize: HOOK_BODY_LIMIT_BYTES }),
    rateLimitByAssessment({
      limiter: harnessHookRateLimiter,
      message: "Too many hook deliveries.",
    }),
    // Every reply here is Claude Code's hook-output shape (an empty object = no
    // decision), not this API's `{ data }` envelope; a hook Claude Code changed
    // the shape of must never stall the turn, so a bad body is a 200 no-op.
    zValidator("json", claudeHookEventSchema, (result, c) => {
      if (!result.success) return c.json({}, 200);
    }),
    async (c) => {
      const receivedAt = new Date();
      const event = c.req.valid("json");
      const harness = c.get("harness");
      const {
        assessmentId,
        purpose,
        isCaptureCommitted,
        disclosureVersion,
        acceptedAt,
        isScreenRecorded,
        status,
      } = harness;
      const provider = detectHookProvider(c.req.header("User-Agent"));

      // Cursor replays Claude's settings file, so its copy of a session is dropped
      // rather than counted as a second Claude session.
      if (c.req.header(HARNESS_HOST_HEADER) === HarnessHookHost.Cursor) {
        return c.json({}, 200);
      }

      // Once capture is committed, the repo token is the one Claude channel; a
      // leftover one-liner install would otherwise record every turn twice.
      if (isCaptureCommitted && purpose === HarnessTokenPurpose.Push) {
        return c.json({}, 200);
      }

      // A timed attempt is only worked on camera, so a prompt sent while nothing
      // records is refused before it reaches the agent; only the raw capture keeps
      // it, marked blocked, and the reply waits on that write.
      if (
        shouldGateUnrecordedPrompt({
          hookEventName: event.hook_event_name,
          purpose,
          isScreenRecorded,
          status,
        }) &&
        !(await isWorkSessionRecordingLive(assessmentId))
      ) {
        logRejectedIngests(
          await Promise.allSettled([
            captureClaudeHookEvent({
              harness,
              event,
              provider,
              receivedAt,
              blocked: true,
            }),
          ]),
        );
        return c.json(
          {
            decision: ClaudeHookDecision.Block,
            reason: UNRECORDED_PROMPT_BLOCK_REASON,
          },
          200,
        );
      }

      // A hook blocks the candidate's turn until we answer, so an ingest fault is
      // logged and answered 200 rather than held open or surfaced as a retry.
      logRejectedIngests(
        await Promise.allSettled([
          captureClaudeHookEvent({
            harness,
            event,
            provider,
            receivedAt,
            blocked: false,
          }),
          ingestClaudeHookEvent({
            assessmentId,
            event,
            receivedAt,
            provider,
            disclosureVersion,
            acceptedAt,
          }),
        ]),
      );
      return c.json({}, 200);
    },
  )
  .post(
    `/hooks/${HarnessRouteSegment.ClaudeCode}/snapshot`,
    harnessAuthMiddleware,
    bodyLimit({ maxSize: HARNESS_SNAPSHOT_BODY_LIMIT_BYTES }),
    rateLimitByAssessment({
      limiter: harnessHookRateLimiter,
      message: "Too many hook deliveries.",
    }),
    // The committed script uploads in the background and discards the reply, so
    // every outcome is a 200: nothing here can stall or fail the candidate's turn.
    zValidator("form", harnessSnapshotUploadSchema, (result, c) => {
      if (!result.success) return c.json({}, 200);
    }),
    async (c) => {
      const receivedAt = new Date();
      const harness = c.get("harness");
      const { purpose, disclosureVersion } = harness;

      // Only the committed script holds a repo token, and only a V7 candidate was
      // told their working tree is diffed; Cursor's replay of the hook is dropped.
      if (
        c.req.header(HARNESS_HOST_HEADER) === HarnessHookHost.Cursor ||
        purpose !== HarnessTokenPurpose.Repo ||
        disclosureVersion < HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION
      ) {
        return c.json({}, 200);
      }

      // An ingest fault loses this window's changes; the script has already
      // moved its chain on, so later windows are unaffected.
      const upload = c.req.valid("form");
      const provider = detectHookProvider(c.req.header("User-Agent"));
      logRejectedIngests(
        await Promise.allSettled([
          captureSnapshotWindow({ harness, upload, provider, receivedAt }),
        ]),
      );
      return c.json({}, 200);
    },
  )
  .post(
    `/hooks/${HarnessRouteSegment.ClaudeCode}/snapshot/missing`,
    harnessAuthMiddleware,
    bodyLimit({ maxSize: HARNESS_SNAPSHOT_MISSING_BODY_LIMIT_BYTES }),
    rateLimitByAssessment({
      limiter: harnessHookRateLimiter,
      message: "Too many hook deliveries.",
    }),
    // Plain text, one sha a line, so the script reads it without a JSON parser.
    // Any failure answers nothing missing: the window then uploads no contents.
    zValidator("form", harnessSnapshotMissingSchema, (result, c) => {
      if (!result.success) return c.text("", 200);
    }),
    async (c) => {
      const { scopeId, purpose, disclosureVersion } = c.get("harness");
      if (
        purpose !== HarnessTokenPurpose.Repo ||
        disclosureVersion < HARNESS_SNAPSHOT_SINCE_DISCLOSURE_VERSION
      ) {
        return c.text("", 200);
      }
      const { manifest } = c.req.valid("form");
      const outcomes = await Promise.allSettled([
        manifest
          .text()
          .then((text) => findMissingFileVersions({ scopeId, manifest: text })),
      ]);
      logRejectedIngests(outcomes);
      const [outcome] = outcomes;
      const missing = outcome?.status === "fulfilled" ? outcome.value : [];
      return c.text(missing.map((sha) => `${sha}\n`).join(""), 200);
    },
  )
  .post(
    `/hooks/${HarnessRouteSegment.ClaudeCode}/transcript`,
    harnessAuthMiddleware,
    bodyLimit({ maxSize: HARNESS_TRANSCRIPT_BODY_LIMIT_BYTES }),
    rateLimitByAssessment({
      limiter: harnessHookRateLimiter,
      message: "Too many hook deliveries.",
    }),
    // The script advances its offset only on a 2xx, by the bytes the answer
    // names, so any refusal or fault re-sends the same range on the next hook.
    zValidator("form", harnessTranscriptUploadSchema, (result, c) => {
      if (!result.success) return c.json({}, 400);
    }),
    async (c) => {
      const receivedAt = new Date();
      const harness = c.get("harness");
      const upload = c.req.valid("form");

      // A range nothing will store is consumed whole, so the client stops sending it.
      if (
        c.req.header(HARNESS_HOST_HEADER) === HarnessHookHost.Cursor ||
        harness.purpose !== HarnessTokenPurpose.Repo
      ) {
        return c.json({ data: { consumedBytes: upload.range.size } }, 200);
      }

      const outcomes = await Promise.allSettled([
        captureTranscriptRange({ harness, upload, receivedAt }),
      ]);
      logRejectedIngests(outcomes);
      const [outcome] = outcomes;
      if (outcome?.status !== "fulfilled") return c.json({}, 500);
      return c.json({ data: { consumedBytes: outcome.value } }, 200);
    },
  )
  .get(
    `/setup/${HarnessRouteSegment.ClaudeCode}`,
    zValidator("query", claudeHookSetupQuerySchema),
    async (c) => {
      try {
        const { token, transport } = c.req.valid("query");
        const apiOrigin = env.WORKBENCH_API_PUBLIC_URL;
        if (!apiOrigin) {
          throw new HarnessNotConnectableError(
            "The harness ingest origin is not configured",
          );
        }
        const { disclosureVersion } = await verifyHarnessSetupToken({
          setupToken: token,
        });
        const script = renderClaudeSetupScript({
          apiOrigin,
          setupToken: token,
          transport: transport ?? HarnessHookTransport.Http,
          disclosureVersion,
        });
        return c.text(script, 200, {
          "Content-Type": "text/plain; charset=utf-8",
        });
      } catch (error) {
        return toHarnessErrorResponse(c, error);
      }
    },
  )
  .post(
    "/setup/exchange",
    zValidator("json", harnessSetupExchangeSchema),
    async (c) => {
      try {
        const { token } = c.req.valid("json");
        const { pushToken, pushExpiresAt } = await exchangeHarnessSetupToken({
          setupToken: token,
        });
        return c.json<{ data: HarnessPushGrant }>(
          { data: { pushToken, pushExpiresAt } },
          200,
        );
      } catch (error) {
        return toHarnessErrorResponse(c, error);
      }
    },
  );
