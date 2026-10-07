import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ASSESSMENT_EVAL_MAX_COST_NANO_USD } from "@/lib/constants/assessment-evals";
import { MODEL_ASSESSMENT_EVAL } from "@/lib/constants/models";
import {
  OPENROUTER_FREE_EVAL_PROVIDER_PREFERENCES,
  OPENROUTER_PROVIDER_PREFERENCES,
} from "@/lib/constants/openrouter";
import { AssessmentEval } from "@/lib/enums/assessment-evals";
import { EvalRunNotAuthenticatedError } from "@/lib/errors/assessment-evals";

const {
  authenticateEvalRunTokenMock,
  recordEvalRunModelUsageMock,
  FREE_MODEL,
} = vi.hoisted(() => ({
  authenticateEvalRunTokenMock: vi.fn(),
  recordEvalRunModelUsageMock: vi.fn(),
  FREE_MODEL: "vendor/model:free",
}));

vi.mock("@/env", () => ({ env: { OPENROUTER_API_KEY: "sk-or-test" } }));
// Both kinds of model allowed at once, whichever the reviewer is on today.
vi.mock("@/lib/constants/code-review", async (importOriginal) => {
  const models = await import("@/lib/constants/models");
  return {
    ...(await importOriginal<typeof import("@/lib/constants/code-review")>()),
    EVAL_MODEL_PROXY_MODELS: [models.MODEL_ASSESSMENT_EVAL, FREE_MODEL],
  };
});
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
  token?: string | null;
  path?: string;
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

const COMPLETIONS_PATH = "/openrouter/v1/chat/completions";

const USAGE = {
  prompt_tokens: 100,
  completion_tokens: 20,
  cost: 0.001,
};

const COMPLETION = {
  model: MODEL_ASSESSMENT_EVAL,
  provider: "DeepInfra",
  choices: [{ message: { role: "assistant", content: "ok" } }],
  usage: USAGE,
};

const SSE_BODY = [
  `data: ${JSON.stringify({ model: MODEL_ASSESSMENT_EVAL, provider: "DeepInfra", choices: [{ delta: { content: "o" } }] })}`,
  "",
  `data: ${JSON.stringify({ model: MODEL_ASSESSMENT_EVAL, provider: "DeepInfra", choices: [], usage: USAGE })}`,
  "",
  "data: [DONE]",
  "",
  "",
].join("\n");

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
  token = "run-token",
  path = COMPLETIONS_PATH,
}: PostInput) {
  return Promise.resolve(
    evalModelProxyRoutes.request(path, {
      method: "POST",
      headers: {
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    }),
  );
}

function forwardedBody(): Record<string, unknown> {
  const init = fetchMock.mock.calls[0]?.[1];
  return JSON.parse(String(init?.body)) as Record<string, unknown>;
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

  test("a request with no bearer is refused in the OpenAI error shape", async () => {
    const response = await post({
      body: { model: MODEL_ASSESSMENT_EVAL },
      token: null,
    });

    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: Record<string, unknown> };
    expect(body.error).toMatchObject({
      type: "authentication_error",
      code: "EVAL_RUN_NOT_AUTHENTICATED",
    });
    expect(typeof body.error.message).toBe("string");
    expect(authenticateEvalRunTokenMock).not.toHaveBeenCalled();
  });

  test("a token that authenticates no running run is refused", async () => {
    authenticateEvalRunTokenMock.mockRejectedValue(
      new EvalRunNotAuthenticatedError(),
    );

    const response = await post({ body: { model: MODEL_ASSESSMENT_EVAL } });

    expect(response.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("a run that has spent its cap is refused before anything is forwarded", async () => {
    authenticateWith(ASSESSMENT_EVAL_MAX_COST_NANO_USD[AssessmentEval.Code]);

    const response = await post({ body: { model: MODEL_ASSESSMENT_EVAL } });

    expect(response.status).toBe(402);
    const body = (await response.json()) as { error: Record<string, unknown> };
    expect(body.error.code).toBe("EVAL_RUN_BUDGET_EXHAUSTED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("a model outside the allowlist is refused", async () => {
    const response = await post({ body: { model: "openai/gpt-5" } });

    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("our provider block replaces the client's and usage is always requested", async () => {
    fetchMock.mockResolvedValue(Response.json(COMPLETION));

    await post({
      body: {
        model: MODEL_ASSESSMENT_EVAL,
        messages: [{ role: "user", content: "hi" }],
        provider: { zdr: false, data_collection: "allow" },
      },
    });

    const forwarded = forwardedBody();
    expect(forwarded.provider).toEqual(OPENROUTER_PROVIDER_PREFERENCES);
    expect(forwarded.usage).toEqual({ include: true });
    expect(forwarded.stream_options).toBeUndefined();
    expect(forwarded.messages).toEqual([{ role: "user", content: "hi" }]);
    const init = fetchMock.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get("authorization")).toBe(
      "Bearer sk-or-test",
    );
  });

  test("a free model is sent the free block, since no free endpoint is ZDR", async () => {
    fetchMock.mockResolvedValue(Response.json(COMPLETION));

    await post({ body: { model: FREE_MODEL, provider: { zdr: false } } });

    expect(forwardedBody().provider).toEqual(
      OPENROUTER_FREE_EVAL_PROVIDER_PREFERENCES,
    );
  });

  test("a streamed request also asks for usage in the stream", async () => {
    fetchMock.mockResolvedValue(
      new Response(SSE_BODY, {
        headers: { "content-type": "text/event-stream" },
      }),
    );

    const response = await post({
      body: { model: MODEL_ASSESSMENT_EVAL, stream: true },
    });
    await response.text();

    expect(forwardedBody().stream_options).toEqual({ include_usage: true });
  });

  test("a plain completion is returned and billed once", async () => {
    fetchMock.mockResolvedValue(Response.json(COMPLETION));

    const response = await post({ body: { model: MODEL_ASSESSMENT_EVAL } });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(COMPLETION);
    expect(recordEvalRunModelUsageMock).toHaveBeenCalledTimes(1);
    expect(recordEvalRunModelUsageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        runId: "run_0",
        attempt: 1,
        modelId: MODEL_ASSESSMENT_EVAL,
        providerSlug: "DeepInfra",
        usage: expect.objectContaining({ costNanoUsd: 1_000_000 }),
      }),
    );
  });

  test("a streamed completion is passed through and billed once, after it drains", async () => {
    fetchMock.mockResolvedValue(
      new Response(SSE_BODY, {
        headers: { "content-type": "text/event-stream" },
      }),
    );

    const response = await post({
      body: { model: MODEL_ASSESSMENT_EVAL, stream: true },
    });

    expect(response.headers.get("content-type")).toBe("text/event-stream");
    expect(await response.text()).toBe(SSE_BODY);
    await vi.waitFor(() =>
      expect(recordEvalRunModelUsageMock).toHaveBeenCalledTimes(1),
    );
    expect(recordEvalRunModelUsageMock).toHaveBeenCalledWith(
      expect.objectContaining({
        providerSlug: "DeepInfra",
        usage: expect.objectContaining({
          promptTokens: 100,
          costNanoUsd: 1_000_000,
        }),
      }),
    );
  });

  test("an upstream failure passes through unbilled", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: { message: "boom" } }, { status: 500 }),
    );

    const response = await post({ body: { model: MODEL_ASSESSMENT_EVAL } });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: { message: "boom" } });
    expect(recordEvalRunModelUsageMock).not.toHaveBeenCalled();
  });

  test("any other path is not proxied", async () => {
    const response = await post({
      body: { model: MODEL_ASSESSMENT_EVAL },
      path: "/openrouter/v1/embeddings",
    });

    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
