import {
  daemonBootstrapSchema,
  gitCredentialsResponseSchema,
  type DaemonBootstrap,
  type DaemonHeartbeat,
  type GitCredentialsResponse,
} from "@/lib/schemas";
import type { DaemonEnv } from "../daemon-env.ts";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The daemon's half of the API contract, already parsed and typed. */
export type HonoClient = {
  readBootstrap: () => Promise<DaemonBootstrap>;
  mintGitCredentials: () => Promise<GitCredentialsResponse>;
  sendHeartbeat: (heartbeat: DaemonHeartbeat) => Promise<void>;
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
        await readData({
          path: "/api/workbench/daemon/bootstrap",
          method: "GET",
        }),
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
  };
}
