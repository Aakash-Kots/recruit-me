import type OpenAI from "openai";
import { APIConnectionTimeoutError, APIUserAbortError } from "openai";
import { z } from "zod/v4";
import {
  OPENROUTER_PROVIDER_PREFERENCES,
  STRUCTURED_COMPLETION_MAX_ATTEMPTS,
} from "@/lib/constants/openrouter";
import {
  ContentPartType,
  LlmProvider,
  MessageRole,
  type ReasoningEffort,
} from "@/lib/enums/ai";
import {
  LlmProviderUnavailableError,
  StructuredCompletionError,
  StructuredCompletionTimeoutError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import { readOpenRouterUsage } from "@/lib/helpers/ai/read-openrouter-usage";
import type {
  CompletionMessage,
  OpenRouterPlugin,
  StructuredCompletionInput,
  StructuredCompletionResult,
} from "@/lib/types/ai";
import { gemini } from "@/server/ai/gemini";
import { openrouter } from "@/server/ai/openrouter";
import { recordLlmUsage } from "@/server/observability/record-llm-usage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SchemaParseOutcome<TResult> =
  { ok: true; data: TResult } | { ok: false; failure: string };

// `reasoning` and `provider` are OpenRouter extensions the OpenAI SDK's param
// type does not know about, so the body is typed here and passed as a variable.
type OpenRouterCompletionBody =
  OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming & {
    reasoning: { effort: ReasoningEffort };
    provider: typeof OPENROUTER_PROVIDER_PREFERENCES;
    plugins?: readonly OpenRouterPlugin[];
    usage: { include: boolean };
  };

// A plain OpenAI body: Gemini's compatible endpoint honours strict JSON schema
// and top-level reasoning_effort, and knows none of OpenRouter's extensions.
type GeminiCompletionBody = Omit<
  OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
  "reasoning_effort"
> & {
  reasoning_effort: ReasoningEffort;
};

type CompletionBody = OpenRouterCompletionBody | GeminiCompletionBody;

type BuildCompletionBodyInput<TResult> = {
  input: StructuredCompletionInput<TResult>;
  messages: CompletionMessage[];
  jsonSchema: Record<string, unknown>;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Parse a raw completion body as JSON and validate it against the schema. */
function parseAgainstSchema<TResult>(
  content: string,
  schema: z.ZodType<TResult>,
): SchemaParseOutcome<TResult> {
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    return { ok: false, failure: "response was not valid JSON" };
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    return { ok: false, failure: z.prettifyError(result.error) };
  }
  return { ok: true, data: result.data };
}

/** Force every object node closed, which strict-mode schema enforcement requires. */
function withClosedObjects(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(withClosedObjects);
  if (node === null || typeof node !== "object") return node;

  const mapped = Object.fromEntries(
    Object.entries(node as Record<string, unknown>).map(([key, value]) => [
      key,
      withClosedObjects(value),
    ]),
  );
  if (mapped.type !== "object") return mapped;

  const properties = (mapped.properties ?? {}) as Record<string, unknown>;
  return {
    ...mapped,
    additionalProperties: false,
    required: Object.keys(properties),
  };
}

/** Drop attached documents, keeping the text a correction turn still needs. */
function toTextOnlyMessages(
  messages: CompletionMessage[],
): CompletionMessage[] {
  return messages.map((message) => {
    if (typeof message.content === "string") return message;

    const text = message.content
      .filter((part) => part.type === ContentPartType.Text)
      .map((part) => part.text)
      .join("\n");
    return {
      role: MessageRole.User,
      content: text || "The document was provided in the previous turn.",
    };
  });
}

/** Read OpenRouter's non-standard `provider` field off a completion response. */
function readServingProvider(completion: object): string | null {
  if (!("provider" in completion)) return null;
  const provider = completion.provider;
  return typeof provider === "string" ? provider : null;
}

/** The client for a provider, or a typed failure when this process has none. */
function resolveClient(provider: LlmProvider): OpenAI {
  if (provider === LlmProvider.OpenRouter) return openrouter;
  if (gemini === null) {
    throw new LlmProviderUnavailableError(
      "Gemini was requested but GEMINI_API_KEY is not set",
    );
  }
  return gemini;
}

// The OpenRouter branch is the only place a provider block is constructed, so no
// call site can omit the data-policy or quantization guarantees.
/** Build the request body in the shape the resolved provider's endpoint expects. */
function buildCompletionBody<TResult>({
  input,
  messages,
  jsonSchema,
}: BuildCompletionBodyInput<TResult>): CompletionBody {
  const responseFormat = {
    type: "json_schema",
    json_schema: {
      name: input.schemaName,
      strict: true,
      schema: withClosedObjects(jsonSchema) as Record<string, unknown>,
    },
  } as const;

  if (input.provider === LlmProvider.Gemini) {
    return {
      model: input.model,
      messages,
      reasoning_effort: input.reasoningEffort,
      response_format: responseFormat,
    };
  }

  return {
    model: input.model,
    messages,
    reasoning: { effort: input.reasoningEffort },
    response_format: responseFormat,
    provider: OPENROUTER_PROVIDER_PREFERENCES,
    plugins: input.plugins,
    // Without this OpenRouter reports neither cost nor cached-token counts, so
    // the ledger records a call it cannot price and a cache it cannot see.
    usage: { include: true },
  };
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Run a chat completion whose response is validated against a Zod schema,
 * retrying with the validation error fed back before giving up.
 */
export async function createStructuredCompletion<TResult>(
  input: StructuredCompletionInput<TResult>,
): Promise<StructuredCompletionResult<TResult>> {
  const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(input.schema, {
    io: "output",
  });
  const client = resolveClient(input.provider ?? LlmProvider.OpenRouter);

  let messages: CompletionMessage[] = [...input.messages];
  let lastFailure = "no response";

  for (
    let attempt = 0;
    attempt < STRUCTURED_COMPLETION_MAX_ATTEMPTS;
    attempt += 1
  ) {
    const body = buildCompletionBody({ input, messages, jsonSchema });
    // Passed as request options rather than in the body: both are transport
    // concerns, and the SDK applies them across its own internal retries too.
    const completion = await client.chat.completions
      .create(body, {
        ...(input.timeoutMs === undefined ? {} : { timeout: input.timeoutMs }),
        ...(input.signal === undefined ? {} : { signal: input.signal }),
      })
      .catch((error: unknown) => {
        // A caller-side abort is the caller leaving, not a failure to report,
        // so it propagates untouched. A timeout becomes a typed error, because
        // "the provider never answered" is copy someone waiting can act on.
        if (error instanceof APIUserAbortError) throw error;
        if (error instanceof APIConnectionTimeoutError) {
          throw new StructuredCompletionTimeoutError(
            `${input.schemaName} timed out waiting for the model`,
          );
        }
        throw error;
      });

    const usage = readOpenRouterUsage(completion.usage);

    // Recorded per attempt rather than per successful call: a schema retry and a
    // truncated response are both billed, and they are the costliest failures.
    await recordLlmUsage({
      stage: input.stage,
      modelId: completion.model,
      providerSlug: readServingProvider(completion),
      ...usage,
    });

    // Truncation produces invalid JSON that a retry reproduces exactly, because
    // the retry inherits the same output ceiling. Fail instead of burning it.
    if (completion.choices[0]?.finish_reason === "length") {
      throw new StructuredCompletionTruncatedError(
        `${input.schemaName} exceeded the model's output limit`,
      );
    }

    const content = completion.choices[0]?.message?.content ?? "";
    const parsed = parseAgainstSchema(content, input.schema);

    if (parsed.ok) {
      return {
        data: parsed.data,
        servingModel: completion.model,
        servingProvider: readServingProvider(completion),
        attemptCount: attempt + 1,
        usage,
      };
    }

    lastFailure = parsed.failure;
    // Documents are stripped before retrying: the model is correcting its own
    // prior output, and re-sending the file would pay for it once per attempt.
    messages = [
      ...toTextOnlyMessages(messages),
      { role: MessageRole.Assistant, content },
      {
        role: MessageRole.User,
        content: `That response did not match the required schema: ${parsed.failure}. Reply with corrected JSON only.`,
      },
    ];
  }

  throw new StructuredCompletionError(
    `${input.schemaName} did not validate after ${STRUCTURED_COMPLETION_MAX_ATTEMPTS} attempts: ${lastFailure}`,
  );
}
