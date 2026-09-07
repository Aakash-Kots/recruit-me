import {
  GITHUB_IMPORT_ITEM_LOGIN_MAX_CHARACTERS,
  GITHUB_LOGIN_PATTERN,
  GITHUB_PROFILE_URL_PATTERN,
  GITHUB_RESERVED_LOGINS,
} from "@/lib/constants/github";
import type { ParsedGithubLogins } from "@/lib/types/github";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Never a space: whitespace-splitting turns a pasted heading like "sarah's
// picks" into "picks", which is a valid login shape, so a stray line would
// silently import a stranger. Held whole, it fails as one unrecognised token.
const TOKEN_SEPARATOR_PATTERN = /[,;\t]+/;

/** Cut a login off the rest of a pasted path, query string or fragment. */
const LOGIN_TERMINATOR_PATTERN = /[/?#]/;

const COMMENT_PREFIX = "#";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The login a single pasted token names, or null when it names none. */
function toGithubLogin(token: string): string | null {
  const withoutHandle = token.trim().replace(/^@/, "");
  const profileUrl = withoutHandle.match(GITHUB_PROFILE_URL_PATTERN);
  const path = profileUrl?.[1] ?? withoutHandle;
  const [login] = path.split(LOGIN_TERMINATOR_PATTERN);

  if (login === undefined || !GITHUB_LOGIN_PATTERN.test(login)) return null;
  if (GITHUB_RESERVED_LOGINS.has(login.toLowerCase())) return null;
  return login;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Runs in the browser for the admin's live preview and again in the server
// action, which is the authority: an action taking a parsed array would leave
// this rule enforced only by the client that happened to submit.
/** Read a pasted block into the GitHub logins it names and the tokens it does not. */
export function parseGithubLogins(raw: string): ParsedGithubLogins {
  const logins: string[] = [];
  const unrecognized: string[] = [];
  const seenLogins = new Set<string>();
  const seenUnrecognized = new Set<string>();
  let duplicateCount = 0;
  let commentCount = 0;

  for (const line of raw.split(/\r?\n/)) {
    if (line.trim().startsWith(COMMENT_PREFIX)) {
      commentCount += 1;
      continue;
    }

    for (const token of line.split(TOKEN_SEPARATOR_PATTERN)) {
      if (token.trim().length === 0) continue;

      const login = toGithubLogin(token);
      if (login === null) {
        const stored = token
          .trim()
          .slice(0, GITHUB_IMPORT_ITEM_LOGIN_MAX_CHARACTERS);
        if (seenUnrecognized.has(stored.toLowerCase())) {
          duplicateCount += 1;
          continue;
        }
        seenUnrecognized.add(stored.toLowerCase());
        unrecognized.push(stored);
        continue;
      }

      // GitHub logins are case-insensitive, so Octocat and octocat are one person.
      if (seenLogins.has(login.toLowerCase())) {
        duplicateCount += 1;
        continue;
      }
      seenLogins.add(login.toLowerCase());
      logins.push(login);
    }
  }

  return { logins, unrecognized, duplicateCount, commentCount };
}
