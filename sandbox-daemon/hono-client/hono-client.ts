import {
  daemonBootstrapSchema,
  gitCredentialsResponseSchema,
  type DaemonBootstrap,
  type DaemonHeartbeat,
  type DaemonTelemetryBatch,
  type GitCredentialsResponse,
  type MarkAgentCredentialInvalidBody,
  type SaveAgentCredentialBody,
} from "@/lib/schemas";
import type { TelemetryResponse } from "@/lib/types/workbench";
import type { DaemonEnv } from "../daemon-env.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The daemon's half of the API contract, already parsed and typed. */
export type HonoClient = {
  readBootstrap: () => Promise<DaemonBootstrap>;
  mintGitCredentials: () => Promise<GitCredentialsResponse>;
  sendHeartbeat: (heartbeat: DaemonHeartbeat) => Promise<void>;
  /** One attempt, answered with the status; throws only when nothing answered. */
  postTelemetry: (batch: DaemonTelemetryBatch) => Promise<TelemetryResponse>;
  /** Escrow a captured token; the server seals it keyed to the candidate. */
  saveAgentCredential: (body: SaveAgentCredentialBody) => Promise<void>;
  /** Flag the credential invalid after a turn failed to authenticate. */
  markAgentCredentialInvalid: (
    body: MarkAgentCredentialInvalidBody,
  ) => Promise<void>;
};

type RequestJsonInput = {
  path: string;
  method: string;
  body?: unknown;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A sandbox reaches the API over the public internet, so a transient failure is
// expected; anything the server answered with is final and not retried.
const MAX_ATTEMPTS = 4;
const RETRY_BASE_MS = 500;

// The forwarder owns telemetry's retries, so a hung request only has to end in
// time for the next attempt rather than succeed.
const TELEMETRY_TIMEOUT_MS = 10_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toDelayMs(attempt: number): number {
  return RETRY_BASE_MS * 2 ** attempt;
}

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

/** A fetch wrapper bound to one sandbox's bearer token and the public API origin. */
export function createHonoClient(env: DaemonEnv): HonoClient {
  async function requestJson({
    path,
    method,
    body,
  }: RequestJsonInput): Promise<unknown> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const response = await fetch(`${env.apiBaseUrl}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${env.daemonToken}`,
          ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }).catch(() => null);

      // Only a missing response or a server-side failure is worth repeating: a
      // 401 or a 400 says the same thing however many times it is asked.
      if (response !== null && response.status < 500) {
        const payload: unknown = await response.json();
        if (!response.ok) {
          throw new Error(
            `${method} ${path} failed with ${response.status}: ${JSON.stringify(payload)}`,
          );
        }

        return payload;
      }

      if (attempt < MAX_ATTEMPTS - 1) {
        await Bun.sleep(toDelayMs(attempt));
      }
    }

    throw new Error(`${method} ${path} failed after ${MAX_ATTEMPTS} attempts`);
  }

  async function readData(input: RequestJsonInput): Promise<unknown> {
    const payload = await requestJson(input);
    if (
      typeof payload !== "object" ||
      payload === null ||
      !("data" in payload)
    ) {
      throw new Error(`${input.method} ${input.path} returned no data`);
    }

    return payload.data;
  }

  return {
    readBootstrap: async () =>
      daemonBootstrapSchema.parse(
        await readData({ path: "/api/workbench/daemon/bootstrap", method: "GET" }),
      ),

    mintGitCredentials: async () =>
      gitCredentialsResponseSchema.parse(
        await readData({
          path: "/api/workbench/daemon/git-credentials",
          method: "POST",
        }),
      ),

    sendHeartbeat: async (heartbeat) => {
      await requestJson({
        path: "/api/workbench/daemon/heartbeat",
        method: "POST",
        body: heartbeat,
      });
    },

    saveAgentCredential: async (body) => {
      await requestJson({
        path: "/api/workbench/daemon/agent-credentials",
        method: "POST",
        body,
      });
    },

    markAgentCredentialInvalid: async (body) => {
      await requestJson({
        path: "/api/workbench/daemon/agent-credentials/invalid",
        method: "POST",
        body,
      });
    },

    // Read status-first and never as JSON: a proxy's HTML error page is still an
    // answer the forwarder can classify, where a parse failure would be a throw.
    postTelemetry: async (batch) => {
      const response = await fetch(
        `${env.apiBaseUrl}/api/workbench/daemon/telemetry`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${env.daemonToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(batch),
          signal: AbortSignal.timeout(TELEMETRY_TIMEOUT_MS),
        },
      );
      await response.body?.cancel();

      return {
        status: response.status,
        retryAfter: response.headers.get("Retry-After"),
      };
    },
  };
}
