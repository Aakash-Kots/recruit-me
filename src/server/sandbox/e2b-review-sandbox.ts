import {
  AuthenticationError,
  CommandExitError,
  FileNotFoundError,
  NotFoundError,
  Sandbox,
  SandboxNotFoundError,
} from "e2b";
import {
  ReviewSandboxConfigurationError,
  ReviewSandboxError,
  ReviewSandboxGoneError,
} from "@/lib/errors/code-review";
import type {
  CreateReviewSandboxInput,
  ReviewSandbox,
  ReviewSandboxCommand,
  ReviewSandboxCommandResult,
  ReviewSandboxFileWrite,
  ReviewSandboxRef,
} from "@/lib/types/code-review";
import { env } from "@/env";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const REVIEW_SANDBOX_METADATA = { purpose: "code_review" };

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A rejected key or an unbuilt template is the operator's to fix, and a gone VM
// stays gone, so none is worth retrying; anything else from E2B may be transient.
function toReviewSandboxError(error: unknown): Error {
  if (error instanceof AuthenticationError) {
    return new ReviewSandboxConfigurationError("E2B rejected E2B_API_KEY");
  }
  if (error instanceof SandboxNotFoundError) {
    return new ReviewSandboxGoneError();
  }
  if (error instanceof NotFoundError) {
    return new ReviewSandboxConfigurationError(
      `E2B has no template named ${env.E2B_REVIEWER_TEMPLATE_ID}; build it with reviewer-runner's build:template`,
    );
  }
  const detail = error instanceof Error ? error.message : String(error);
  return new ReviewSandboxError(`The review sandbox failed: ${detail}`);
}

/** The command surface of one connected review VM. */
function toReviewSandbox(sandbox: Sandbox): ReviewSandbox {
  const run = async ({
    command,
    cwd,
    envs,
    timeoutMs,
    user,
  }: ReviewSandboxCommand): Promise<ReviewSandboxCommandResult> => {
    try {
      const result = await sandbox.commands.run(command, {
        cwd,
        envs: envs === undefined ? undefined : { ...envs },
        timeoutMs,
        user,
      });
      return { exitCode: result.exitCode, stdout: result.stdout, stderr: result.stderr };
    } catch (error) {
      // A non-zero exit is the caller's to classify from stderr, not an E2B failure.
      if (error instanceof CommandExitError) {
        return { exitCode: error.exitCode, stdout: error.stdout, stderr: error.stderr };
      }
      throw toReviewSandboxError(error);
    }
  };

  return {
    providerSandboxId: sandbox.sandboxId,
    run,
    launch: async ({ command, cwd, envs, user }: ReviewSandboxCommand): Promise<void> => {
      try {
        // `timeoutMs: 0` disables the default 60s command timeout, which would
        // reap a slot a minute in; the slot's own deadline bounds it instead.
        await sandbox.commands.run(command, {
          background: true,
          cwd,
          envs: envs === undefined ? undefined : { ...envs },
          timeoutMs: 0,
          user,
        });
      } catch (error) {
        throw toReviewSandboxError(error);
      }
    },
    writeFile: async ({ path, content, user }: ReviewSandboxFileWrite): Promise<void> => {
      try {
        await sandbox.files.write(path, content, { user });
      } catch (error) {
        throw toReviewSandboxError(error);
      }
    },
    readFile: async (path: string): Promise<string | null> => {
      try {
        return await sandbox.files.read(path, { user: "root" });
      } catch (error) {
        if (error instanceof FileNotFoundError) return null;
        throw toReviewSandboxError(error);
      }
    },
    kill: async (): Promise<void> => {
      await killReviewSandbox({ providerSandboxId: sandbox.sandboxId });
    },
  };
}

// /////////////////////////////////////////////
/* Sandbox */
// /////////////////////////////////////////////

// Every `env` read is inside a call, not at module scope: `next build` collects
// page data with SKIP_ENV_VALIDATION set, where every E2B_* value is undefined.
/** Start a review VM from the reviewer template; E2B kills it at `timeoutMs`. */
export async function createReviewSandbox({
  timeoutMs,
}: CreateReviewSandboxInput): Promise<ReviewSandbox> {
  if (env.E2B_REVIEWER_TEMPLATE_ID === undefined) {
    throw new ReviewSandboxConfigurationError("E2B_REVIEWER_TEMPLATE_ID is not set");
  }
  if (env.WORKBENCH_API_PUBLIC_URL === undefined) {
    throw new ReviewSandboxConfigurationError(
      "WORKBENCH_API_PUBLIC_URL is not set, so the reviewer cannot reach the model proxy",
    );
  }

  try {
    const sandbox = await Sandbox.create(env.E2B_REVIEWER_TEMPLATE_ID, {
      apiKey: env.E2B_API_KEY,
      metadata: REVIEW_SANDBOX_METADATA,
      timeoutMs,
      lifecycle: { onTimeout: "kill" },
    });
    return toReviewSandbox(sandbox);
  } catch (error) {
    throw toReviewSandboxError(error);
  }
}

/** Reconnect to a running review VM by its E2B id. */
export async function connectReviewSandbox({
  providerSandboxId,
}: ReviewSandboxRef): Promise<ReviewSandbox> {
  try {
    return toReviewSandbox(
      await Sandbox.connect(providerSandboxId, { apiKey: env.E2B_API_KEY }),
    );
  } catch (error) {
    throw toReviewSandboxError(error);
  }
}

/** Kill a review VM. Idempotent: one that is already gone counts as killed. */
export async function killReviewSandbox({
  providerSandboxId,
}: ReviewSandboxRef): Promise<void> {
  try {
    await Sandbox.kill(providerSandboxId, { apiKey: env.E2B_API_KEY });
  } catch (error) {
    if (error instanceof SandboxNotFoundError) return;
    throw toReviewSandboxError(error);
  }
}
