import { ROBOTS_TXT_MAX_BYTES } from "@/lib/constants/public-fetch";
import type { RobotsPolicy, RobotsRule } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ParseRobotsTxtInput = {
  body: string;
  /** Our product token; groups are matched on it case-insensitively. */
  userAgentToken: string;
};

type RobotsGroup = {
  userAgents: string[];
  rules: RobotsRule[];
  crawlDelayMs: number | null;
};

type RobotsParseState = {
  groups: RobotsGroup[];
  sitemaps: string[];
  /** A user-agent line after a rule opens a new group; consecutive ones share a group. */
  isOpeningGroup: boolean;
};

type RobotsLine = {
  key: string;
  value: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function readRobotsLine(rawLine: string): RobotsLine | null {
  const line = (rawLine.split("#")[0] ?? "").trim();
  const separatorIndex = line.indexOf(":");
  if (separatorIndex <= 0) return null;
  return {
    key: line.slice(0, separatorIndex).trim().toLowerCase(),
    value: line.slice(separatorIndex + 1).trim(),
  };
}

function replaceLastGroup(
  groups: RobotsGroup[],
  update: (group: RobotsGroup) => RobotsGroup,
): RobotsGroup[] {
  const lastGroup = groups.at(-1);
  return lastGroup === undefined ? groups : [...groups.slice(0, -1), update(lastGroup)];
}

function applyRobotsLine(state: RobotsParseState, { key, value }: RobotsLine): RobotsParseState {
  switch (key) {
    case "user-agent": {
      const userAgent = value.toLowerCase();
      return state.isOpeningGroup
        ? {
            ...state,
            groups: replaceLastGroup(state.groups, (group) => ({
              ...group,
              userAgents: [...group.userAgents, userAgent],
            })),
          }
        : {
            ...state,
            groups: [...state.groups, { userAgents: [userAgent], rules: [], crawlDelayMs: null }],
            isOpeningGroup: true,
          };
    }
    case "allow":
    case "disallow": {
      // An empty value matches nothing; a rule before any user-agent line has no group.
      if (value === "" || state.groups.length === 0) return { ...state, isOpeningGroup: false };
      const rule: RobotsRule = { isAllow: key === "allow", pattern: value };
      return {
        ...state,
        groups: replaceLastGroup(state.groups, (group) => ({
          ...group,
          rules: [...group.rules, rule],
        })),
        isOpeningGroup: false,
      };
    }
    case "crawl-delay": {
      const seconds = Number(value);
      if (!Number.isFinite(seconds) || seconds < 0 || state.groups.length === 0) {
        return { ...state, isOpeningGroup: false };
      }
      return {
        ...state,
        groups: replaceLastGroup(state.groups, (group) => ({
          ...group,
          crawlDelayMs: group.crawlDelayMs ?? Math.round(seconds * 1_000),
        })),
        isOpeningGroup: false,
      };
    }
    case "sitemap":
      return value === "" ? state : { ...state, sitemaps: [...state.sitemaps, value] };
    default:
      return state;
  }
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// RFC 9309: every group naming our token applies, merged; else every "*" group; else
// nothing is disallowed. Sitemap lines belong to no group.
/** The robots.txt rules that apply to one user agent. */
export function parseRobotsTxt({ body, userAgentToken }: ParseRobotsTxtInput): RobotsPolicy {
  const { groups, sitemaps } = body
    .slice(0, ROBOTS_TXT_MAX_BYTES)
    .split(/\r\n|\r|\n/)
    .map(readRobotsLine)
    .reduce<RobotsParseState>(
      (state, line) => (line === null ? state : applyRobotsLine(state, line)),
      { groups: [], sitemaps: [], isOpeningGroup: false },
    );

  const token = userAgentToken.toLowerCase();
  const namedGroups = groups.filter((group) =>
    group.userAgents.some((userAgent) => userAgent.split("/")[0] === token),
  );
  const appliedGroups =
    namedGroups.length > 0 ? namedGroups : groups.filter((group) => group.userAgents.includes("*"));

  return {
    rules: appliedGroups.flatMap((group) => group.rules),
    crawlDelayMs: appliedGroups.find((group) => group.crawlDelayMs !== null)?.crawlDelayMs ?? null,
    sitemaps,
  };
}
