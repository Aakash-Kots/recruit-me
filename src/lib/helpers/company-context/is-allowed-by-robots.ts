import type { RobotsPolicy, RobotsRule } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type IsAllowedByRobotsInput = {
  policy: RobotsPolicy;
  /** The URL's path and query, e.g. "/blog?page=2". */
  path: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROBOTS_TXT_PATH = "/robots.txt";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Iterative "*" matching, never a RegExp: patterns come from any site, and a pattern
// like "/*a*a*a*$" would backtrack catastrophically as a regular expression.
function matchesWildcard(glob: string, text: string): boolean {
  let globIndex = 0;
  let textIndex = 0;
  let starGlobIndex = -1;
  let starTextIndex = 0;

  while (textIndex < text.length) {
    if (globIndex < glob.length && glob[globIndex] === "*") {
      starGlobIndex = globIndex;
      starTextIndex = textIndex;
      globIndex += 1;
    } else if (globIndex < glob.length && glob[globIndex] === text[textIndex]) {
      globIndex += 1;
      textIndex += 1;
    } else if (starGlobIndex !== -1) {
      globIndex = starGlobIndex + 1;
      starTextIndex += 1;
      textIndex = starTextIndex;
    } else {
      return false;
    }
  }
  while (globIndex < glob.length && glob[globIndex] === "*") globIndex += 1;
  return globIndex === glob.length;
}

// A trailing "$" anchors the pattern to the end of the path; otherwise it is a prefix.
function matchesRobotsPattern(pattern: string, path: string): boolean {
  return pattern.endsWith("$")
    ? matchesWildcard(pattern.slice(0, -1), path)
    : matchesWildcard(`${pattern}*`, path);
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// RFC 9309: the longest matching pattern decides, Allow wins a tie, and no match allows.
/** Whether robots.txt lets us fetch a path. */
export function isAllowedByRobots({ policy, path }: IsAllowedByRobotsInput): boolean {
  if (path === ROBOTS_TXT_PATH) return true;

  const decidingRule = policy.rules
    .filter((rule) => matchesRobotsPattern(rule.pattern, path))
    .reduce<RobotsRule | null>((best, rule) => {
      if (best === null || rule.pattern.length > best.pattern.length) return rule;
      if (rule.pattern.length === best.pattern.length && rule.isAllow) return rule;
      return best;
    }, null);

  return decidingRule?.isAllow ?? true;
}
