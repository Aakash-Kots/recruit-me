import { env } from "@/env";
import { VoyageRequestError } from "@/lib/errors/ai";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type VoyageRequestInput = {
  path: string;
  body: Record<string, unknown>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const VOYAGE_API_BASE_URL = "https://api.voyageai.com/v1";

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

// Voyage publishes no TypeScript SDK, so this is the one place the base URL,
// auth header, and error typing live. Embed and rerank callers build on it.
/** Send an authenticated POST to the Voyage API, throwing a typed error on failure. */
export async function voyageRequest<TResponse>(
  input: VoyageRequestInput,
): Promise<TResponse> {
  const response = await fetch(`${VOYAGE_API_BASE_URL}${input.path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.VOYAGE_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input.body),
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new VoyageRequestError(
      `Voyage ${input.path} returned ${response.status}: ${detail}`,
    );
  }

  return (await response.json()) as TResponse;
}
