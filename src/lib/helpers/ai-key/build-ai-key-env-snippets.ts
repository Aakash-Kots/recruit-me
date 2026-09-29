import { AI_KEY_PROXY_PATH } from "@/lib/constants/ai-keys";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import type { AiKeyEnvSnippet } from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildAiKeyEnvSnippetsInput = {
  provider: AiKeyProvider;
  apiOrigin: string;
  token: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Join `export NAME=value` lines into one pasteable shell block. */
function toExportBlock(
  variables: ReadonlyArray<readonly [string, string]>,
): string {
  return variables
    .map(([name, value]) => `export ${name}="${value}"`)
    .join("\n");
}

// Each base URL is the provider's own origin swapped for the proxy, so a tool
// appends the same paths it would send the provider directly.
/** The shell snippets that point each common tool for a provider at the proxy. */
export function buildAiKeyEnvSnippets({
  provider,
  apiOrigin,
  token,
}: BuildAiKeyEnvSnippetsInput): AiKeyEnvSnippet[] {
  const proxyBase = `${apiOrigin.replace(/\/+$/, "")}${AI_KEY_PROXY_PATH}/${provider}`;

  switch (provider) {
    case AiKeyProvider.Anthropic:
      return [
        {
          label: "Claude Code and Anthropic SDKs",
          body: toExportBlock([
            ["ANTHROPIC_BASE_URL", proxyBase],
            ["ANTHROPIC_API_KEY", token],
          ]),
        },
      ];
    case AiKeyProvider.OpenAi:
      return [
        {
          label: "Codex CLI and OpenAI SDKs",
          body: toExportBlock([
            ["OPENAI_BASE_URL", `${proxyBase}/v1`],
            ["OPENAI_API_KEY", token],
          ]),
        },
      ];
    case AiKeyProvider.OpenRouter:
      return [
        {
          label: "OpenAI-compatible tools",
          body: toExportBlock([
            ["OPENAI_BASE_URL", `${proxyBase}/api/v1`],
            ["OPENAI_API_KEY", token],
          ]),
        },
        {
          label: "Claude Code",
          body: toExportBlock([
            ["ANTHROPIC_BASE_URL", `${proxyBase}/api`],
            ["ANTHROPIC_AUTH_TOKEN", token],
            ["ANTHROPIC_API_KEY", ""],
          ]),
        },
      ];
    case AiKeyProvider.Gemini:
      return [
        {
          label: "Gemini CLI and Google GenAI SDKs",
          body: toExportBlock([
            ["GOOGLE_GEMINI_BASE_URL", proxyBase],
            ["GEMINI_API_KEY", token],
          ]),
        },
      ];
  }
}
