import {
  AuthenticationError,
  NotFoundError,
  Sandbox,
  SandboxNotFoundError,
} from "e2b";
import {
  WORKBENCH_DAEMON_PORT,
  WORKBENCH_HEALTH_POLL_INTERVAL_MS,
  WORKBENCH_PREVIEW_FORWARDING_DOMAIN,
  WORKBENCH_PREVIEW_PORT_PLACEHOLDER,
  WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS,
  WORKBENCH_SANDBOX_TIMEOUT_MS,
} from "@/lib/constants/workbench";
import { SandboxProviderKind, SandboxRuntimeState } from "@/lib/enums/workbench";
import {
  SandboxConfigurationError,
  SandboxGoneError,
  SandboxProvisionError,
} from "@/lib/errors/workbench";
import type {
  BuildPortOriginTemplateInput,
  CreateSandboxInput,
  RefreshSandboxTimeoutInput,
  SandboxHandle,
} from "@/lib/types/workbench";
import type { SandboxProvider } from "@/server/sandbox/sandbox-provider";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Started by absolute path: the background command runs without a login shell,
// so bun is not on PATH. Output is redirected to a file because a background
// command's stdout is discarded, and a daemon that dies silently is unreadable.
const DAEMON_START_COMMAND =
  "/home/user/.bun/bin/bun run /home/user/daemon/daemon.js >> /home/user/.workbench/daemon.log 2>&1";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A sandbox the provider has forgotten is recoverable — the open path recreates
// from it — while a rejected key or an unbuilt template is the operator's to fix,
// so neither is worth retrying as a provisioning failure.
function toSandboxError(error: unknown): Error {
  if (error instanceof SandboxNotFoundError) return new SandboxGoneError();

  if (error instanceof AuthenticationError) {
    return new SandboxConfigurationError("E2B rejected E2B_API_KEY");
  }
  if (error instanceof NotFoundError) {
    return new SandboxConfigurationError(
      `E2B has no template named ${env.E2B_WORKBENCH_TEMPLATE_ID}; build it with sandbox-daemon's build:template`,
    );
  }

  const detail = error instanceof Error ? error.message : String(error);
  return new SandboxProvisionError(
    `The workbench could not be started: ${detail}`,
  );
}

async function waitForDaemon(daemonUrl: string): Promise<void> {
  const deadline = Date.now() + WORKBENCH_SANDBOX_CREATE_TIMEOUT_MS;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${daemonUrl}/health`);
      if (response.ok) return;
    } catch {
      // The forwarded port refuses connections until the daemon binds it.
    }
    await new Promise((resolve) =>
      setTimeout(resolve, WORKBENCH_HEALTH_POLL_INTERVAL_MS),
    );
  }

  throw new SandboxProvisionError(
    "The workbench did not answer its health check in time",
  );
}

async function startDaemon(
  sandbox: Sandbox,
  envs: Record<string, string>,
): Promise<string> {
  // The secrets are command-scoped rather than sandbox-scoped so the terminal
  // 03 opens for the candidate never inherits them. `timeoutMs: 0` disables the
  // default 60s command timeout, which would otherwise reap the daemon a minute in.
  await sandbox.commands.run(DAEMON_START_COMMAND, {
    background: true,
    envs,
    timeoutMs: 0,
  });

  const daemonUrl = `https://${sandbox.getHost(WORKBENCH_DAEMON_PORT)}`;
  await waitForDaemon(daemonUrl);

  return daemonUrl;
}

// /////////////////////////////////////////////
/* Provider */
// /////////////////////////////////////////////

/** The E2B implementation of the sandbox seam. */
export function createE2bSandboxProvider(): SandboxProvider {
  // Every `env` read is inside a call, not at module scope: `next build` collects
  // page data with SKIP_ENV_VALIDATION set, where every E2B_* value is undefined.
  return {
    kind: SandboxProviderKind.E2b,

    create: async ({
      assessmentId,
      sandboxId,
      envs,
      timeoutMs,
    }: CreateSandboxInput): Promise<SandboxHandle> => {
      try {
        const sandbox = await Sandbox.create(env.E2B_WORKBENCH_TEMPLATE_ID, {
          apiKey: env.E2B_API_KEY,
          metadata: { assessmentId, sandboxId },
          timeoutMs,
          lifecycle: { onTimeout: "pause" },
        });

        return {
          providerSandboxId: sandbox.sandboxId,
          daemonUrl: await startDaemon(sandbox, envs),
        };
      } catch (error) {
        throw toSandboxError(error);
      }
    },

    resume: async (providerSandboxId: string): Promise<SandboxHandle> => {
      try {
        // Connecting resumes a paused sandbox and restores its processes, so the
        // daemon is already listening; only the host has to be re-read.
        const sandbox = await Sandbox.connect(providerSandboxId, {
          apiKey: env.E2B_API_KEY,
          timeoutMs: WORKBENCH_SANDBOX_TIMEOUT_MS,
        });

        const daemonUrl = `https://${sandbox.getHost(WORKBENCH_DAEMON_PORT)}`;
        await waitForDaemon(daemonUrl);

        return { providerSandboxId: sandbox.sandboxId, daemonUrl };
      } catch (error) {
        throw toSandboxError(error);
      }
    },

    pause: async (providerSandboxId: string): Promise<void> => {
      try {
        // A `false` return is a sandbox that was already paused, which is the
        // outcome the caller wanted.
        await Sandbox.pause(providerSandboxId, { apiKey: env.E2B_API_KEY });
      } catch (error) {
        throw toSandboxError(error);
      }
    },

    refreshTimeout: async ({
      providerSandboxId,
      timeoutMs,
    }: RefreshSandboxTimeoutInput): Promise<void> => {
      try {
        await Sandbox.setTimeout(providerSandboxId, timeoutMs, {
          apiKey: env.E2B_API_KEY,
        });
      } catch (error) {
        throw toSandboxError(error);
      }
    },

    terminate: async (providerSandboxId: string): Promise<void> => {
      try {
        await Sandbox.kill(providerSandboxId, { apiKey: env.E2B_API_KEY });
      } catch (error) {
        throw toSandboxError(error);
      }
    },

    buildPortOriginTemplate: ({
      providerSandboxId,
      daemonUrl,
    }: BuildPortOriginTemplateInput): string | null => {
      const template = `https://${WORKBENCH_PREVIEW_PORT_PLACEHOLDER}-${providerSandboxId}.${WORKBENCH_PREVIEW_FORWARDING_DOMAIN}`;

      // The daemon URL came from `getHost` at create/resume, so substituting the
      // daemon port must reproduce it exactly; a mismatch means the host format
      // drifted, and linking a guessed host is worse than hiding the menu.
      const daemonOrigin = template.replace(
        WORKBENCH_PREVIEW_PORT_PLACEHOLDER,
        String(WORKBENCH_DAEMON_PORT),
      );
      if (daemonOrigin !== daemonUrl) {
        console.error(
          `Preview origin ${daemonOrigin} does not match daemon URL ${daemonUrl}; hiding preview`,
        );
        return null;
      }

      return template;
    },

    readRuntimeState: async (
      providerSandboxId: string,
    ): Promise<SandboxRuntimeState> => {
      try {
        const info = await Sandbox.getInfo(providerSandboxId, {
          apiKey: env.E2B_API_KEY,
        });
        return info.state === "paused"
          ? SandboxRuntimeState.Paused
          : SandboxRuntimeState.Running;
      } catch (error) {
        if (error instanceof SandboxNotFoundError) {
          return SandboxRuntimeState.Gone;
        }
        throw toSandboxError(error);
      }
    },
  };
}
