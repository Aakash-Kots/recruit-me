// This is the ONE place the repo imports a vendor model SDK. Everywhere else we
// reach models through OpenRouter by our own servers; the exception holds because
// the Claude Agent SDK runs the candidate's own subscription inside the sandbox,
// where OpenRouter has no equivalent, and nothing it touches leaves this process.
import {
  query,
  type Options,
  type Query,
  type SDKUserMessage,
} from "@anthropic-ai/claude-agent-sdk";
import { WORKBENCH_AGENT_DISPOSE_GRACE_MS } from "@/lib/constants/workbench";
import { AgentProviderKind } from "@/lib/enums/workbench";
import { buildAgentEnv } from "@/lib/helpers/workbench/build-agent-env";
import type { AgentStreamEvent } from "@/lib/schemas";
import type {
  AgentProvider,
  AgentSessionHandle,
  StartAgentSessionInput,
} from "./agent-provider.ts";
import { createPromptQueue } from "./create-prompt-queue.ts";
import {
  initialMapClaudeMessageState,
  mapClaudeMessage,
  type MapClaudeMessageState,
} from "./map-claude-message.ts";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function toUserMessage(text: string): SDKUserMessage {
  return {
    type: "user",
    message: { role: "user", content: text },
    parent_tool_use_id: null,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// /////////////////////////////////////////////
/* Provider */
// /////////////////////////////////////////////

// The mapper state lives in this closure, not the events() generator, so a
// concurrent interrupt() can flip its flag between two SDK messages.
/** The Claude Code backend: one streaming-input `query()` per agent session. */
export function createClaudeCodeAgentProvider(): AgentProvider {
  return {
    kind: AgentProviderKind.ClaudeCode,
    startSession: (input: StartAgentSessionInput): AgentSessionHandle => {
      const prompts = createPromptQueue<SDKUserMessage>();
      const abortController = new AbortController();
      let state: MapClaudeMessageState = initialMapClaudeMessageState();
      let disposed = false;

      const options: Options = {
        cwd: input.cwd,
        resume: input.providerSessionId ?? undefined,
        permissionMode: "bypassPermissions",
        allowDangerouslySkipPermissions: true,
        includePartialMessages: true,
        systemPrompt: { type: "preset", preset: "claude_code" },
        settingSources: ["project"],
        tools: { type: "preset", preset: "claude_code" },
        env: buildAgentEnv({
          credentialToken: input.credentialToken,
          processEnv: process.env,
        }),
        abortController,
      };

      let run: Query;
      try {
        run = query({ prompt: prompts.iterable, options });
      } catch (error) {
        // A synchronous spawn failure is surfaced on the event stream, so the
        // supervisor never has to catch a throw from startSession.
        return spawnFailureHandle(state, describeError(error));
      }

      async function* events(): AsyncIterable<AgentStreamEvent> {
        try {
          for await (const message of run) {
            const result = mapClaudeMessage(state, { kind: "sdk", message });
            state = result.state;
            yield* result.events;
          }
        } catch (error) {
          if (disposed) return;
          const result = mapClaudeMessage(state, {
            kind: "process_exit",
            message: describeError(error),
          });
          state = result.state;
          yield* result.events;
        }
      }

      return {
        send: (text) => prompts.push(toUserMessage(text)),
        events,
        interrupt: async () => {
          state = mapClaudeMessage(state, { kind: "interrupt_requested" }).state;
          await run.interrupt();
        },
        dispose: async () => {
          disposed = true;
          prompts.close();
          await sleep(WORKBENCH_AGENT_DISPOSE_GRACE_MS);
          abortController.abort();
        },
        readProviderSessionId: () => state.providerSessionId,
      };
    },
  };
}

// A session whose process never started still owes the supervisor one event; this
// handle carries the crash on events() and no-ops the rest.
function spawnFailureHandle(
  state: MapClaudeMessageState,
  detail: string,
): AgentSessionHandle {
  return {
    send: () => {},
    events: async function* () {
      yield* mapClaudeMessage(state, { kind: "process_exit", message: detail })
        .events;
    },
    interrupt: async () => {},
    dispose: async () => {},
    readProviderSessionId: () => state.providerSessionId,
  };
}
