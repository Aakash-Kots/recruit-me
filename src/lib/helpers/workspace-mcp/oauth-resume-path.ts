import { OAUTH_SIGNED_QUERY_PARAMS } from "@/lib/constants/workspace-mcp";
import { AppRoute } from "@/lib/enums/routes";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Signing in satisfies both; left in, authorize would send the person straight
// back to the login page they just came from.
const SATISFIED_PROMPTS = ["login", "create"];

const PROMPT_PARAM = "prompt";

/** The one param no authorize request can be served without. */
const CLIENT_ID_PARAM = "client_id";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// base64url because the login page only accepts a query-free callback path;
// nothing is trusted here, since authorize re-validates the whole request.
/** The path that replays an authorize request once its visitor has signed in. */
export function buildOAuthResumePath(signedQuery: URLSearchParams): string {
  const replayedEntries = Array.from(signedQuery)
    .filter(([key]) => !OAUTH_SIGNED_QUERY_PARAMS.includes(key))
    .map(([key, value]): [string, string] =>
      key === PROMPT_PARAM
        ? [
            key,
            value
              .split(" ")
              .filter((prompt) => prompt && !SATISFIED_PROMPTS.includes(prompt))
              .join(" "),
          ]
        : [key, value],
    )
    .filter(([key, value]) => key !== PROMPT_PARAM || value !== "");
  const encoded = Buffer.from(
    new URLSearchParams(replayedEntries).toString(),
  ).toString("base64url");

  return `${AppRoute.OAuthResume}/${encoded}`;
}

/** The authorize query a resume path carries, or null when it carries none. */
export function readOAuthResumeQuery(encoded: string): URLSearchParams | null {
  const query = new URLSearchParams(
    Buffer.from(encoded, "base64url").toString("utf8"),
  );
  return query.has(CLIENT_ID_PARAM) ? query : null;
}
