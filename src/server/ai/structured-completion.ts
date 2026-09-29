import type OpenAI from "openai";
import { APIConnectionTimeoutError, APIUserAbortError } from "openai";
import { z } from "zod/v4";
import { MODEL_UNION_ALPHA } from "@/lib/constants/models";
import {
  OPENROUTER_PROVIDER_PREFERENCES,
  STRUCTURED_COMPLETION_MAX_ATTEMPTS,
} from "@/lib/constants/openrouter";
import { ContentPartType, MessageRole, type ReasoningEffort } from "@/lib/enums/ai";
import {
  StructuredCompletionError,
  StructuredCompletionTimeoutError,
  StructuredCompletionTruncatedError,
} from "@/lib/errors/ai";
import { readOpenRouterUsage } from "@/lib/helpers/ai/read-openrouter-usage";
import { toStrictJsonSchema } from "@/lib/helpers/ai/to-strict-json-schema";
import type {
  CompletionMessage,
  OpenRouterProviderPreferences,
  StructuredCompletionInput,
  StructuredCompletionResult,
} from "@/lib/types/ai";
import { openrouter } from "@/server/ai/openrouter";
import { recordLlmUsage } from "@/server/observability/record-llm-usage";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SchemaParseOutcome<TResult> =
  { ok: true; data: TResult } | { ok: false; failure: string };

// `reasoning`, `provider` and `usage.include` are OpenRouter extensions the OpenAI
// SDK's param type does not know about, so the body is typed here and passed as a
// variable. `reasoning`/`provider` are absent on the union-alpha attempt.
type OpenRouterCompletionBody =
  OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming & {
    reasoning?: { effort: ReasoningEffort };
    provider?: OpenRouterProviderPreferences;
    usage: { include: boolean };
  };

type RunCompletionAttemptInput<TResult> = {
  input: StructuredCompletionInput<TResult>;
  initialMessages: CompletionMessage[];
  buildBody: (messages: CompletionMessage[]) => OpenRouterCompletionBody;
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

// union-alpha's cloaked endpoint rejects response-format schema enforcement, so the
// schema rides in the prompt and the validation-retry loop enforces the shape.
/** A system directive telling a schema-less model exactly what JSON to return. */
function buildSchemaDirective(
  schemaName: string,
  strictSchema: Record<string, unknown>,
): CompletionMessage {
  return {
    role: MessageRole.System,
    content: `Respond with a single JSON object and nothing else — no prose, no markdown fences. It must conform exactly to this JSON Schema named "${schemaName}", using only the properties it defines and including every required one:\n${JSON.stringify(strictSchema)}`,
  };
}

// Runs one model to a schema-valid result, retrying with the validation error fed
// back. Throws on transport failure, timeout, truncation, or exhausted retries, so
// the caller can fall back to another model or surface a typed error.
/** Drive a single model through the validate-and-retry loop. */
async function runCompletionAttempt<TResult>({
  input,
  initialMessages,
  buildBody,
}: RunCompletionAttemptInput<TResult>): Promise<
  StructuredCompletionResult<TResult>
> {
  let messages: CompletionMessage[] = [...initialMessages];
  let lastFailure = "no response";

  for (
    let attempt = 0;
    attempt < STRUCTURED_COMPLETION_MAX_ATTEMPTS;
    attempt += 1
  ) {
    const body = buildBody(messages);
    // Passed as request options rather than in the body: both are transport
    // concerns, and the SDK applies them across its own internal retries too.
    const completion = await openrouter.chat.completions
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

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Run a schema-validated chat completion on union-alpha, falling back to the
 * stage's own model on any failure so a stage never degrades below what it ships.
 */
export async function createStructuredCompletion<TResult>(
  input: StructuredCompletionInput<TResult>,
): Promise<StructuredCompletionResult<TResult>> {
  const { $schema: _ignored, ...jsonSchema } = z.toJSONSchema(input.schema, {
    io: "output",
  });
  const strictSchema = toStrictJsonSchema(jsonSchema) as Record<string, unknown>;

  // Primary: union-alpha. Its endpoint offers no json_schema enforcement, no
  // reasoning param, and no ZDR/quantization guarantees, so the schema is prompted,
  // json_object mode is used, and no provider block is sent.
  try {
    return await runCompletionAttempt({
      input,
      initialMessages: [
        buildSchemaDirective(input.schemaName, strictSchema),
        ...input.messages,
      ],
      buildBody: (messages) => ({
        model: MODEL_UNION_ALPHA,
        messages,
        response_format: { type: "json_object" },
        plugins: input.plugins,
        usage: { include: true },
      }),
    });
  } catch (error) {
    // A caller-side abort means the caller left; do not spend a fallback call.
    if (error instanceof APIUserAbortError) throw error;
    const reason = error instanceof Error ? error.message : "the model call failed";
    console.error(
      `[structured-completion] union-alpha failed for ${input.schemaName}, falling back to ${input.model}: ${reason}`,
    );
  }

  // Fallback: the stage's own model with native strict json_schema, reasoning
  // effort, and the full ZDR/quantization provider block — the prior behaviour.
  return runCompletionAttempt({
    input,
    initialMessages: [...input.messages],
    buildBody: (messages) => ({
      model: input.model,
      messages,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: input.schemaName,
          strict: true,
          schema: strictSchema,
        },
      },
      reasoning: { effort: input.reasoningEffort },
      provider: input.provider ?? OPENROUTER_PROVIDER_PREFERENCES,
      // Without this OpenRouter reports neither cost nor cached-token counts, so
      // the ledger records a call it cannot price and a cache it cannot see.
      usage: { include: true },
      ...(input.plugins === undefined ? {} : { plugins: input.plugins }),
    }),
  });
}
