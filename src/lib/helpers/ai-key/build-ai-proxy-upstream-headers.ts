// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildAiProxyUpstreamHeadersInput = {
  incoming: Headers;
  forwardedHeaders: readonly string[];
  authHeaders: Readonly<Record<string, string>>;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// An allowlist rather than a denylist: the candidate's key arrives in whichever
// auth header their SDK uses, and none of those may reach the provider.
/** The headers sent upstream: allowlisted client headers plus the workspace key. */
export function buildAiProxyUpstreamHeaders({
  incoming,
  forwardedHeaders,
  authHeaders,
}: BuildAiProxyUpstreamHeadersInput): Headers {
  const passed = forwardedHeaders.flatMap((name): [string, string][] => {
    const value = incoming.get(name);
    return value === null ? [] : [[name, value]];
  });
  return new Headers([...passed, ...Object.entries(authHeaders)]);
}
