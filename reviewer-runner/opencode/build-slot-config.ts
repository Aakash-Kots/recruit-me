import type { Config, PermissionConfig } from "@opencode-ai/sdk/v2";
import {
  CODE_REVIEW_OPENCODE_AGENT,
  CODE_REVIEW_OPENCODE_PROVIDER,
} from "@/lib/constants/code-review";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildSlotConfigInput = {
  systemFile: string;
  maxSteps: number;
  /** The Anthropic model id the proxy serves this review with. */
  model: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// OpenCode takes the last matching rule, and no match means "ask", which would
// hang a headless run; so `*` comes first and every later rule is allow or deny.
// Bash stays denied: its rules match each command's text, which can omit a
// redirect on an enclosing group, so even an allowlisted `git log` could write files.
const REVIEWER_PERMISSION: PermissionConfig = {
  "*": "deny",
  read: "allow",
  grep: "allow",
  glob: "allow",
  bash: "deny",
  edit: "deny",
  task: "deny",
  skill: "deny",
  lsp: "deny",
  webfetch: "deny",
  websearch: "deny",
  todowrite: "deny",
  question: "deny",
  doom_loop: "deny",
  external_directory: "deny",
};

// Built-in agents a client could switch to; each carries its own permissions.
const DISABLED_BUILT_IN_AGENTS = ["build", "plan", "general", "explore"];

// Below the model's own window, so a runaway transcript compacts before it gets
// expensive; the proxy's budget is the real cap. Thinking counts toward output.
const MODEL_CONTEXT_TOKENS = 200_000;
const MODEL_OUTPUT_TOKENS = 64_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Secrets arrive as `{env:}` references, and the prompt as a `{file:}` one because
// OpenCode expands `{env:}` across inline config text but never inside file content.
/** The whole OpenCode config for one slot: one read-only agent on the metered proxy. */
export function buildSlotConfig({
  systemFile,
  maxSteps,
  model,
}: BuildSlotConfigInput): Config {
  const providerModel = `${CODE_REVIEW_OPENCODE_PROVIDER}/${model}`;
  return {
    model: providerModel,
    small_model: providerModel,
    default_agent: CODE_REVIEW_OPENCODE_AGENT,
    enabled_providers: [CODE_REVIEW_OPENCODE_PROVIDER],
    provider: {
      [CODE_REVIEW_OPENCODE_PROVIDER]: {
        npm: "@ai-sdk/anthropic",
        name: "Telos proxy",
        options: {
          baseURL: "{env:REVIEW_PROXY_URL}",
          apiKey: "{env:REVIEW_RUN_TOKEN}",
        },
        models: {
          // The model rejects a non-default temperature, so none is sent.
          [model]: {
            name: model,
            temperature: false,
            reasoning: true,
            tool_call: true,
            limit: {
              context: MODEL_CONTEXT_TOKENS,
              output: MODEL_OUTPUT_TOKENS,
            },
          },
        },
      },
    },
    agent: {
      ...Object.fromEntries(
        DISABLED_BUILT_IN_AGENTS.map((name) => [name, { disable: true }]),
      ),
      [CODE_REVIEW_OPENCODE_AGENT]: {
        mode: "primary",
        prompt: `{file:${systemFile}}`,
        steps: maxSteps,
        permission: REVIEWER_PERMISSION,
      },
    },
    permission: REVIEWER_PERMISSION,
    // Pruning old tool output edits the history, which re-bills the whole
    // transcript at the uncached rate on the next turn.
    compaction: { prune: false },
    instructions: [],
    mcp: {},
    plugin: [],
    share: "disabled",
    autoupdate: false,
    snapshot: false,
    formatter: false,
    lsp: false,
  };
}
