// Settles by measurement whether the adjudication rubric is ever served from a
// provider-side cache. Two identical calls per endpoint: if the prefix caches
// anywhere, the second reports non-zero cached tokens. Costs cents.
import type OpenAI from "openai";
import {
  MODEL_CLAIM_ADJUDICATION,
  MODEL_CLAIM_ADJUDICATION_ESCALATION,
} from "@/lib/constants/models";
import {
  OPENROUTER_MODELS_URL,
  OPENROUTER_PROVIDER_PREFERENCES,
} from "@/lib/constants/openrouter";
import { MessageRole } from "@/lib/enums/ai";
import { buildClaimAdjudicationMessages } from "@/lib/helpers/verification/build-claim-adjudication-messages";
import { readOpenRouterUsage } from "@/lib/helpers/ai/read-openrouter-usage";
import {
  openRouterEndpointsResponseSchema,
  type OpenRouterEndpoint,
} from "@/lib/schemas";
import type { CompletionMessage } from "@/lib/types/ai";
import { openrouter } from "@/server/ai/openrouter";
import { loadAdjudicationFixtures } from "./load-adjudication-fixtures";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// `provider` and `usage` are OpenRouter extensions the OpenAI SDK's param type
// does not know about, so the body is typed here and passed as a variable.
type ProbeCompletionBody =
  OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming & {
    provider: typeof OPENROUTER_PROVIDER_PREFERENCES & {
      only: string[];
      allow_fallbacks: boolean;
    };
    usage: { include: boolean };
  };

type ProbeEndpointInput = {
  model: string;
  endpoint: OpenRouterEndpoint;
  messages: CompletionMessage[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The models a verdict can be bought from, tier one first. */
const PROBED_MODELS = [
  MODEL_CLAIM_ADJUDICATION,
  MODEL_CLAIM_ADJUDICATION_ESCALATION,
];

// What production's adjudication call asks for, and therefore what
// `require_parameters` narrows its routing to. An endpoint missing any of these
// never serves a verdict, so its cache behaviour cannot matter.
const ADJUDICATION_REQUIRED_PARAMETERS = [
  "response_format",
  "structured_outputs",
  "reasoning",
];

// Enough to force a real forward pass and no more. The answer is in the usage
// block, so paying for output would buy nothing.
const PROBE_MAX_COMPLETION_TOKENS = 16;

/** Asked twice per endpoint, so the second call has a warm prefix to hit. */
const PROBE_CALLS_PER_ENDPOINT = 2;

/** Usage reports cost in nano-USD, which is not a unit anyone reads. */
const NANO_USD_PER_USD = 1_000_000_000;

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Read every endpoint OpenRouter lists for a model. */
async function readModelEndpoints(
  model: string,
): Promise<OpenRouterEndpoint[]> {
  const response = await fetch(`${OPENROUTER_MODELS_URL}/${model}/endpoints`);
  if (!response.ok) {
    throw new Error(
      `OpenRouter returned ${response.status} listing endpoints for ${model}`,
    );
  }

  const parsed = openRouterEndpointsResponseSchema.safeParse(
    await response.json(),
  );
  if (!parsed.success) {
    throw new Error(`Endpoint listing for ${model} did not parse`);
  }
  return parsed.data.data.endpoints;
}

/** The parameters production asks for that this endpoint cannot serve. */
function readMissingParameters(endpoint: OpenRouterEndpoint): string[] {
  return ADJUDICATION_REQUIRED_PARAMETERS.filter(
    (parameter) => !endpoint.supported_parameters.includes(parameter),
  );
}

/** Whether production's own routing filter could ever reach this endpoint. */
function isRoutable(endpoint: OpenRouterEndpoint): boolean {
  const quantizations: readonly string[] =
    OPENROUTER_PROVIDER_PREFERENCES.quantizations;
  return (
    endpoint.quantization !== null &&
    quantizations.includes(endpoint.quantization) &&
    readMissingParameters(endpoint).length === 0
  );
}

/** Why an endpoint that caches is still not one a verdict could come from. */
function describeExclusion(endpoint: OpenRouterEndpoint): string {
  const missing = readMissingParameters(endpoint);
  const reasons = [
    `quantization ${endpoint.quantization ?? "unreported"}`,
    missing.length > 0 ? `no ${missing.join(", ")}` : null,
  ].filter((reason): reason is string => reason !== null);
  return reasons.join("; ");
}

// Pinned to one endpoint with fallbacks off, because a silent reroute between
// the two calls would read as a cache miss and prove nothing.
/** Send the same prompt twice to one endpoint and report the cached tokens. */
async function probeEndpoint(input: ProbeEndpointInput): Promise<number> {
  let cachedOnLastCall = 0;

  for (let call = 1; call <= PROBE_CALLS_PER_ENDPOINT; call += 1) {
    const body: ProbeCompletionBody = {
      model: input.model,
      messages: input.messages,
      max_tokens: PROBE_MAX_COMPLETION_TOKENS,
      provider: {
        ...OPENROUTER_PROVIDER_PREFERENCES,
        only: [input.endpoint.tag],
        allow_fallbacks: false,
      },
      usage: { include: true },
    };

    const completion = await openrouter.chat.completions.create(body);
    const usage = readOpenRouterUsage(completion.usage);
    cachedOnLastCall = usage.cachedPromptTokens ?? 0;

    // Cost alongside the token counts, because a cache hit that is billed at
    // full price is a statistic rather than a saving.
    console.log(
      `    call ${call}  prompt ${String(usage.promptTokens).padStart(5)}  cached ${String(cachedOnLastCall).padStart(5)}  written ${String(usage.cacheWriteTokens ?? 0).padStart(5)}  cost ${usage.costNanoUsd === null ? "unreported" : `$${(usage.costNanoUsd / NANO_USD_PER_USD).toFixed(7)}`}`,
    );
  }

  return cachedOnLastCall;
}

// /////////////////////////////////////////////
/* Probe */
// /////////////////////////////////////////////

const [fixture] = await loadAdjudicationFixtures();
if (!fixture) {
  throw new Error("No adjudication fixture to take the production rubric from");
}

// The fixture is a vehicle for the rubric and nothing else: its user turn holds
// a real candidate's evidence, so it is dropped rather than sent to 20 endpoints.
const [rubric] = buildClaimAdjudicationMessages(fixture);
if (!rubric) throw new Error("The adjudication prompt rendered no rubric");

const messages: CompletionMessage[] = [
  rubric,
  {
    role: MessageRole.User,
    content: "Reply with the single word ok. This is a caching probe.",
  },
];

let cachedAnywhere = false;

for (const model of PROBED_MODELS) {
  const endpoints = await readModelEndpoints(model);
  const routable = endpoints.filter(isRoutable);

  const declaring = endpoints.filter(
    (endpoint) => endpoint.supports_implicit_caching,
  );

  console.log("");
  console.log(
    `${model} — ${routable.length} routable of ${endpoints.length} endpoint(s), ${declaring.length} declaring implicit caching`,
  );

  // An endpoint that caches but cannot serve a structured verdict is not a
  // saving, and printing it is the difference between "nobody caches" and
  // "the one that does is unreachable".
  for (const endpoint of declaring.filter((endpoint) => !isRoutable(endpoint))) {
    console.log(
      `  declares caching but is unroutable: ${endpoint.tag} — ${describeExclusion(endpoint)}`,
    );
  }

  for (const endpoint of routable) {
    console.log(
      `  ${endpoint.provider_name} (${endpoint.tag}) declares implicit caching: ${endpoint.supports_implicit_caching}`,
    );
    const cached = await probeEndpoint({ model, endpoint, messages });
    if (cached > 0) cachedAnywhere = true;
  }
}

console.log("");
console.log(
  cachedAnywhere
    ? "Some endpoint cached the rubric. The routing question is open again."
    : "No endpoint cached the rubric. Every claim pays full price for the prefix.",
);

export {};
