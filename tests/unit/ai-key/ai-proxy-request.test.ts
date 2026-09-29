import { describe, expect, test } from "vitest";
import { buildAiProxyUpstreamHeaders } from "@/lib/helpers/ai-key/build-ai-proxy-upstream-headers";
import { buildAiProxyUpstreamUrl } from "@/lib/helpers/ai-key/build-ai-proxy-upstream-url";
import { withStreamUsageReporting } from "@/lib/helpers/ai-key/with-stream-usage-reporting";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("buildAiProxyUpstreamHeaders", () => {
  test("passes only allowlisted headers and swaps in the workspace key", () => {
    const headers = buildAiProxyUpstreamHeaders({
      incoming: new Headers({
        "x-api-key": "rmk_candidate",
        authorization: "Bearer rmk_candidate",
        "x-goog-api-key": "rmk_candidate",
        cookie: "session=1",
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      }),
      forwardedHeaders: ["anthropic-version", "content-type", "anthropic-beta"],
      authHeaders: { "x-api-key": "sk-workspace" },
    });

    expect(Object.fromEntries(headers.entries())).toEqual({
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
      "x-api-key": "sk-workspace",
    });
  });
});

describe("buildAiProxyUpstreamUrl", () => {
  test("drops a query-string key and keeps the rest of the query", () => {
    expect(
      buildAiProxyUpstreamUrl({
        origin: "https://generativelanguage.googleapis.com",
        path: "/v1beta/models/gemini-2.5-pro:streamGenerateContent",
        search: new URLSearchParams({ key: "rmk_candidate", alt: "sse" }),
      }),
    ).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:streamGenerateContent?alt=sse",
    );
  });

  test("leaves no dangling question mark when nothing is kept", () => {
    expect(
      buildAiProxyUpstreamUrl({
        origin: "https://api.anthropic.com",
        path: "/v1/messages",
        search: new URLSearchParams({ key: "rmk_candidate" }),
      }),
    ).toBe("https://api.anthropic.com/v1/messages");
  });
});

describe("withStreamUsageReporting", () => {
  test("switches usage reporting on for a streamed request, keeping other options", () => {
    expect(
      withStreamUsageReporting({
        model: "gpt-5",
        stream: true,
        stream_options: { include_obfuscation: false },
      }),
    ).toEqual({
      model: "gpt-5",
      stream: true,
      stream_options: { include_obfuscation: false, include_usage: true },
    });
  });

  test("leaves an unstreamed request alone", () => {
    expect(withStreamUsageReporting({ model: "gpt-5" })).toEqual({
      model: "gpt-5",
    });
  });
});
