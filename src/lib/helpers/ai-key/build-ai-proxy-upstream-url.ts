// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildAiProxyUpstreamUrlInput = {
  origin: string;
  path: string;
  search: URLSearchParams;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Google SDKs may put the API key in the query; ours must never be forwarded.
const API_KEY_QUERY_PARAMETER = "key";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The query is kept (`?beta=true`, `?alt=sse` change what the provider does);
// only the key parameter is dropped.
/** The provider URL a proxied request is sent to. */
export function buildAiProxyUpstreamUrl({
  origin,
  path,
  search,
}: BuildAiProxyUpstreamUrlInput): string {
  const kept = new URLSearchParams(
    [...search.entries()].filter(([name]) => name !== API_KEY_QUERY_PARAMETER),
  );
  const query = kept.toString();
  return `${origin}${path}${query === "" ? "" : `?${query}`}`;
}
