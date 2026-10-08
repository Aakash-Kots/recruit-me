import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ASSESSMENT_EVAL_MAX_COST_NANO_USD } from "@/lib/constants/assessment-evals";
import { CODE_REVIEW_EFFORT } from "@/lib/constants/code-review";
import { MODEL_CODE_REVIEW } from "@/lib/constants/models";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { EvalRunNotAuthenticatedError } from "@/lib/errors/assessment-evals";

const { authenticateEvalRunTokenMock, recordEvalRunModelUsageMock } =
  vi.hoisted(() => ({
    authenticateEvalRunTokenMock: vi.fn(),
    recordEvalRunModelUsageMock: vi.fn(),
  }));

vi.mock("@/env", () => ({ env: { ANTHROPIC_API_KEY: "sk-ant-test" } }));
vi.mock("@/server/db/client", () => ({ db: {}, dbRead: {} }));
vi.mock(
  "@/server/services/assessment-evals/authenticate-eval-run-token",
  () => ({
    authenticateEvalRunToken: authenticateEvalRunTokenMock,
  }),
);
vi.mock(
  "@/server/services/assessment-evals/record-eval-run-model-usage",
  () => ({
    recordEvalRunModelUsage: recordEvalRunModelUsageMock,
  }),
);

const { evalModelProxyRoutes } = await import(
  "../../../server/routes/eval-model-proxy"
);

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PostInput = {
  body: Record<string, unknown>;
  headers?: Record<string, string>;
  path?: string;
};

type ErrorBody = {
  type: string;
  error: { type: string; message: string };
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const MESSAGES_PATH = "/anthropic/v1/messages";

const RUN_TOKEN_HEADERS = { "x-api-key": "run-token" };

// $2 / $10 per MTok, cache reads $0.20, 5-minute cache writes $2.50.
const MESSAGE = {
  id: "msg_1",
  type: "message",
  role: "assistant",
  model: MODEL_CODE_REVIEW,
  content: [{ type: "text", text: "ok" }],
  stop_reason: "end_turn",
  usage: {
    input_tokens: 100,
    cache_read_input_tokens: 1000,
    cache_creation_input_tokens: 0,
    output_tokens: 20,
  },
};
const MESSAGE_COST_NANO_USD = 100 * 2000 + 1000 * 200 + 20 * 10_000;

const SSE_BODY = [
  "event: message_start",
  `data: ${JSON.stringify({ type: "message_start", message: { ...MESSAGE, content: [], usage: { input_tokens: 100, cache_read_input_tokens: 1000, cache_creation_input_tokens: 400, output_tokens: 1 } } })}`,
  "",
  "event: content_block_delta",
  `data: ${JSON.stringify({ type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "ok" } })}`,
  "",
  "event: message_delta",
  `data: ${JSON.stringify({ type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: 20 } })}`,
  "",
  "event: message_stop",
  `data: ${JSON.stringify({ type: "message_stop" })}`,
  "",
  "",
].join("\n");
const STREAM_COST_NANO_USD = 100 * 2000 + 1000 * 200 + 400 * 2500 + 20 * 10_000;

const fetchMock = vi.fn<typeof fetch>();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function authenticateWith(costNanoUsd: number): void {
  authenticateEvalRunTokenMock.mockResolvedValue({
    runId: `run_${costNanoUsd}`,
    attempt: 1,
    eval: AssessmentEval.Code,
    costNanoUsd,
  });
}

function post({
  body,
  headers = RUN_TOKEN_HEADERS,
  path = MESSAGES_PATH,
}: PostInput) {
  return Promise.resolve(
    evalModelProxyRoutes.request(path, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

function forwardedBody(): Record<string, unknown> {
  const init = fetchMock.mock.calls[0]?.[1];
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
}

function forwardedHeaders(): Headers {
  return new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("eval model proxy", () => {
  beforeEach(() => {
    authenticateEvalRunTokenMock.mockReset();
    recordEvalRunModelUsageMock.mockReset().mockResolvedValue(undefined);
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    authenticateWith(0);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("a request with no token is refused in the Anthropic error shape", async () => {
    const response = await post({
      body: { model: MODEL_CODE_REVIEW },
      headers: {},
    });

    expect(response.status).toBe(401);
    const body = (await response.json()) as ErrorBody;
    expect(body.type).toBe("error");
    expect(body.error.type).toBe("authentication_error");
    expect(typeof body.error.message).toBe("string");
    expect(authenticateEvalRunTokenMock).not.toHaveBeenCalled();
  });

  test("the run token is read from x-api-key, as the Anthropic SDK sends it", async () => {
    fetchMock.mockResolvedValue(Response.json(MESSAGE));

    await post({ body: { model: MODEL_CODE_REVIEW } });

    expect(authenticateEvalRunTokenMock).toHaveBeenCalledWith({
      token: "run-token",
    });
  });

  test("a bearer token is still accepted", async () => {
    fetchMock.mockResolvedValue(Response.json(MESSAGE));

    await post({
      body: { model: MODEL_CODE_REVIEW },
      headers: { Authorization: "Bearer run-token" },
    });

    expect(authenticateEvalRunTokenMock).toHaveBeenCalledWith({
      token: "run-token",
    });
  });

  test("a token that authenticates no running run is refused", async () => {
    authenticateEvalRunTokenMock.mockRejectedValue(
      new EvalRunNotAuthenticatedError(),
    );

    const response = await post({ body: { model: MODEL_CODE_REVIEW } });

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("a run that has spent its cap is refused before anything is forwarded", async () => {
    authenticateWith(ASSESSMENT_EVAL_MAX_COST_NANO_USD[AssessmentEval.Code]);

    const response = await post({ body: { model: MODEL_CODE_REVIEW } });

    expect(response.status).toBe(402);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.type).toBe("billing_error");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("a model outside the allowlist is refused", async () => {
    const response = await post({ body: { model: "claude-opus-5-5" } });

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("the body is rewritten to what the model accepts, with our key", async () => {
    fetchMock.mockResolvedValue(Response.json(MESSAGE));

    await post({
      body: {
        model: MODEL_CODE_REVIEW,
        max_tokens: 64_000,
        messages: [{ role: "user", content: "hi" }],
        temperature: 0.1,
        top_p: 0.9,
        top_k: 40,
        thinking: { type: "enabled", budget_tokens: 16_000 },
        output_config: { format: { type: "json_schema" }, effort: "max" },
        tool_choice: { type: "tool", name: "answer" },
      },
    });

    const forwarded = forwardedBody();
    expect(forwarded).not.toHaveProperty("temperature");
    expect(forwarded).not.toHaveProperty("top_p");
    expect(forwarded).not.toHaveProperty("top_k");
    expect(forwarded.thinking).toEqual({
      type: "adaptive",
      block_binding: { prefix_mismatch_behavior: "drop_block" },
    });
    expect(forwarded.output_config).toEqual({
      format: { type: "json_schema" },
      effort: CODE_REVIEW_EFFORT,
    });
    expect(forwarded.tool_choice).toEqual({ type: "auto" });
    expect(forwarded.fallbacks).toBe("default");
    expect(forwarded.max_tokens).toBe(64_000);
    expect(forwarded.messages).toEqual([{ role: "user", content: "hi" }]);
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
      "https://api.anthropic.com/v1/messages",
    );
    expect(forwardedHeaders().get("x-api-key")).toBe("sk-ant-test");
    expect(forwardedHeaders().get("anthropic-version")).toBe("2023-06-01");
  });

  test("an unforced tool choice is left alone", async () => {
    fetchMock.mockResolvedValue(Response.json(MESSAGE));

    await post({
      body: { model: MODEL_CODE_REVIEW, tool_choice: { type: "none" } },
    });

    expect(forwardedBody().tool_choice).toEqual({ type: "none" });
  });

  test("our betas are merged into the agent's, once each", async () => {
    fetchMock.mockResolvedValue(Response.json(MESSAGE));

    await post({
      body: { model: MODEL_CODE_REVIEW },
      headers: {
        ...RUN_TOKEN_HEADERS,
        "anthropic-version": "2023-06-01",
        "anthropic-beta":
          "interleaved-thinking-2025-05-14, server-side-fallback-2026-07-01",
      },
    });

    expect(forwardedHeaders().get("anthropic-beta")?.split(",")).toEqual([
      "interleaved-thinking-2025-05-14",
      "server-side-fallback-2026-07-01",
      "thinking-binding-controls-2026-08-01",
    ]);
  });

  test("automatic caching is added when the agent marks no breakpoint", async () => {
    fetchMock.mockResolvedValue(Response.json(MESSAGE));

    await post({
      body: {
        model: MODEL_CODE_REVIEW,
        messages: [{ role: "user", content: "hi" }],
      },
    });

    expect(forwardedBody().cache_control).toEqual({ type: "ephemeral" });
  });

  test("automatic caching is not added when every breakpoint slot is taken", async () => {
    fetchMock.mockResolvedValue(Response.json(MESSAGE));
    const marked = {
      type: "text",
      text: "x",
      cache_control: { type: "ephemeral" },
    };

    await post({
      body: {
        model: MODEL_CODE_REVIEW,
        system: [marked, marked],
        messages: [
          { role: "user", content: [marked] },
          { role: "assistant", content: [marked] },
        ],
      },
    });

    expect(forwardedBody()).not.toHaveProperty("cache_control");
  });

  test("a plain message is returned and billed once at the model's list price", async () => {
    fetchMock.mockResolvedValue(Response.json(MESSAGE));

    const response = await post({ body: { model: MODEL_CODE_REVIEW } });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(MESSAGE);
    expect(recordEvalRunModelUsageMock).toHaveBeenCalledTimes(1);
    expect(recordEvalRunModelUsageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: "run_0",
        attempt: 1,
        modelId: MODEL_CODE_REVIEW,
        providerSlug: "anthropic",
        usage: {
          promptTokens: 1100,
          completionTokens: 20,
          cachedPromptTokens: 1000,
          cacheWriteTokens: 0,
          costNanoUsd: MESSAGE_COST_NANO_USD,
        },
      }),
    );
  });

  test("a streamed message is passed through and billed once, after it drains", async () => {
    fetchMock.mockResolvedValue(
      new Response(SSE_BODY, {
        headers: { "content-type": "text/event-stream" },
      }),
    );

    const response = await post({
      body: { model: MODEL_CODE_REVIEW, stream: true },
    });

    expect(response.headers.get("content-type")).toBe("text/event-stream");
    expect(await response.text()).toBe(SSE_BODY);
    await vi.waitFor(() =>
      expect(recordEvalRunModelUsageMock).toHaveBeenCalledTimes(1),
    );
    expect(recordEvalRunModelUsageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        modelId: MODEL_CODE_REVIEW,
        providerSlug: "anthropic",
        usage: {
          promptTokens: 1500,
          completionTokens: 20,
          cachedPromptTokens: 1000,
          cacheWriteTokens: 400,
          costNanoUsd: STREAM_COST_NANO_USD,
        },
      }),
    );
  });

  test("a call a fallback model served is billed as that model", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ ...MESSAGE, model: "claude-sonnet-5" }),
    );

    await post({ body: { model: MODEL_CODE_REVIEW } });

    expect(recordEvalRunModelUsageMock).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: "claude-sonnet-5" }),
    );
  });

  test("an upstream failure passes through unbilled", async () => {
    const upstreamError = {
      type: "error",
      error: { type: "overloaded_error", message: "boom" },
    };
    fetchMock.mockResolvedValue(Response.json(upstreamError, { status: 529 }));

    const response = await post({ body: { model: MODEL_CODE_REVIEW } });

    expect(response.status).toBe(529);
    expect(await response.json()).toEqual(upstreamError);
    expect(recordEvalRunModelUsageMock).not.toHaveBeenCalled();
  });

  test("any other path is not proxied", async () => {
    const response = await post({
      body: { model: MODEL_CODE_REVIEW },
      path: "/anthropic/v1/messages/count_tokens",
    });

    expect(response.status).toBe(404);
    const body = (await response.json()) as ErrorBody;
    expect(body.error.type).toBe("not_found_error");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
