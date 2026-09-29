import { describe, expect, test } from "vitest";
import { AiKeyProvider } from "@/lib/enums/ai-keys";
import { buildAiKeyEnvSnippets } from "@/lib/helpers/ai-key/build-ai-key-env-snippets";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const API_ORIGIN = "https://api.example.com/";
const TOKEN = "rmk_token";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildAiKeyEnvSnippets", () => {
  test("points Claude Code at the Anthropic route, trimming the origin's slash", () => {
    expect(
      buildAiKeyEnvSnippets({
        provider: AiKeyProvider.Anthropic,
        apiOrigin: API_ORIGIN,
        token: TOKEN,
      }),
    ).toEqual([
      {
        label: "Claude Code and Anthropic SDKs",
        body: [
          'export ANTHROPIC_BASE_URL="https://api.example.com/api/ai-key/anthropic"',
          'export ANTHROPIC_API_KEY="rmk_token"',
        ].join("\n"),
      },
    ]);
  });

  test("gives OpenAI tools the /v1 base", () => {
    const [snippet] = buildAiKeyEnvSnippets({
      provider: AiKeyProvider.OpenAi,
      apiOrigin: API_ORIGIN,
      token: TOKEN,
    });
    expect(snippet?.body).toContain(
      'OPENAI_BASE_URL="https://api.example.com/api/ai-key/openai/v1"',
    );
  });

  test("gives OpenRouter an OpenAI-compatible and a Claude Code snippet", () => {
    const snippets = buildAiKeyEnvSnippets({
      provider: AiKeyProvider.OpenRouter,
      apiOrigin: API_ORIGIN,
      token: TOKEN,
    });
    expect(snippets.map((snippet) => snippet.body)).toEqual([
      expect.stringContaining(
        'OPENAI_BASE_URL="https://api.example.com/api/ai-key/openrouter/api/v1"',
      ),
      expect.stringContaining('ANTHROPIC_AUTH_TOKEN="rmk_token"'),
    ]);
  });

  test("points Gemini CLI at the Gemini route", () => {
    const [snippet] = buildAiKeyEnvSnippets({
      provider: AiKeyProvider.Gemini,
      apiOrigin: API_ORIGIN,
      token: TOKEN,
    });
    expect(snippet?.body).toContain(
      'GOOGLE_GEMINI_BASE_URL="https://api.example.com/api/ai-key/gemini"',
    );
  });
});
