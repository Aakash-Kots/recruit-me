import { createParser } from "eventsource-parser";
import { EMPTY_AI_RESPONSE_USAGE } from "@/lib/constants/ai-keys";
import type { AiUsageFormat } from "@/lib/enums/ai-keys";
import { accumulateAiUsage } from "@/lib/helpers/ai-key/accumulate-ai-usage";
import { buildAiProxyUpstreamHeaders } from "@/lib/helpers/ai-key/build-ai-proxy-upstream-headers";
import { buildAiProxyUpstreamUrl } from "@/lib/helpers/ai-key/build-ai-proxy-upstream-url";
import type {
  AiProviderAdapter,
  AiProxyRoute,
  AiResponseUsage,
} from "@/lib/types/ai-keys";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ForwardAiProviderRequestInput = {
  adapter: AiProviderAdapter;
  route: AiProxyRoute;
  path: string;
  search: URLSearchParams;
  incomingHeaders: Headers;
  body: Record<string, unknown>;
  providerApiKey: string;
  /** Called once with everything the response reported, after it has fully arrived. */
  onUsage: (usage: AiResponseUsage) => Promise<void>;
};

type ReadResponseUsageInput = {
  stream: ReadableStream<Uint8Array>;
  format: AiUsageFormat;
  isEventStream: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The body is re-streamed already decoded, so its original encoding and length
// no longer describe it; the runtime sets its own framing.
const DROPPED_RESPONSE_HEADERS = [
  "content-encoding",
  "content-length",
  "transfer-encoding",
  "connection",
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A broken stream still bills what it reported before breaking, so the partial
// usage is returned rather than thrown away.
async function readResponseUsage({
  stream,
  format,
  isEventStream,
}: ReadResponseUsageInput): Promise<AiResponseUsage> {
  if (!isEventStream) {
    const parsed: unknown = JSON.parse(await new Response(stream).text());
    const events: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
    return events.reduce<AiResponseUsage>(
      (usage, event) => accumulateAiUsage({ format, usage, event }),
      EMPTY_AI_RESPONSE_USAGE,
    );
  }

  let usage = EMPTY_AI_RESPONSE_USAGE;
  const parser = createParser({
    onEvent: (event) => {
      try {
        usage = accumulateAiUsage({
          format,
          usage,
          event: JSON.parse(event.data),
        });
      } catch {
        // `[DONE]` and other non-JSON frames carry no usage.
      }
    },
  });
  const decoder = new TextDecoder();
  const reader = stream.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return usage;
      parser.feed(decoder.decode(value, { stream: true }));
    }
  } catch (error) {
    console.error(
      "[ai-key-proxy] response stream broke while metering:",
      error,
    );
    return usage;
  }
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// The client gets the provider's bytes untouched from one branch of a tee while
// the other is metered. The upstream fetch is not tied to the client, so a
// client that hangs up still has the whole response metered.
/** Send a candidate's request to the provider on the workspace key and meter what comes back. */
export async function forwardAiProviderRequest({
  adapter,
  route,
  path,
  search,
  incomingHeaders,
  body,
  providerApiKey,
  onUsage,
}: ForwardAiProviderRequestInput): Promise<Response> {
  const upstream = await fetch(
    buildAiProxyUpstreamUrl({ origin: adapter.origin, path, search }),
    {
      method: "POST",
      headers: buildAiProxyUpstreamHeaders({
        incoming: incomingHeaders,
        forwardedHeaders: adapter.forwardedHeaders,
        authHeaders: adapter.buildAuthHeaders(providerApiKey),
      }),
      body: JSON.stringify(adapter.prepareBody({ path, body })),
    },
  );

  const headers = new Headers(
    [...upstream.headers.entries()].filter(
      ([name]) => !DROPPED_RESPONSE_HEADERS.includes(name.toLowerCase()),
    ),
  );
  const respond = (responseBody: ReadableStream<Uint8Array> | null) =>
    new Response(responseBody, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    });

  // A failed call is not billed by the provider, so it is not metered here.
  if (!upstream.ok || upstream.body === null || route.usageFormat === null) {
    return respond(upstream.body);
  }

  const [clientBranch, meterBranch] = upstream.body.tee();
  const format = route.usageFormat;
  const isEventStream = (upstream.headers.get("content-type") ?? "").includes(
    "text/event-stream",
  );
  void readResponseUsage({ stream: meterBranch, format, isEventStream })
    .then(onUsage)
    .catch((error: unknown) => {
      console.error("[ai-key-proxy] failed to meter a response:", error);
    });

  return respond(clientBranch);
}
