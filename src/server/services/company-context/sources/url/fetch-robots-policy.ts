import {
  COMPANY_CONTEXT_FETCH_USER_AGENT,
  COMPANY_CONTEXT_ROBOTS_USER_AGENT_TOKEN,
} from "@/lib/constants/company-context";
import {
  CompanySourceRateLimitedError,
  CompanySourceUnavailableError,
} from "@/lib/errors/company-context";
import {
  PublicFetchContentTypeError,
  PublicFetchHttpError,
  PublicFetchNetworkError,
  PublicFetchTimeoutError,
} from "@/lib/errors/public-fetch";
import { parseRobotsTxt } from "@/lib/helpers/company-context/parse-robots-txt";
import type { RobotsPolicy } from "@/lib/schemas";
import { fetchPublicUrl } from "@/server/lib/network/fetch-public-url";
import { decodeFetchedPage } from "@/server/services/company-context/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FetchRobotsPolicyInput = {
  /** e.g. "https://acme.com". */
  origin: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ALLOW_ALL_POLICY: RobotsPolicy = { rules: [], crawlDelayMs: null, sitemaps: [] };
const ROBOTS_CONTENT_TYPES: readonly string[] = ["text/plain"];
const HTTP_TOO_MANY_REQUESTS = 429;

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

// RFC 9309: a missing robots.txt (4xx) allows everything, but an unreachable one (5xx,
// timeout) means assume full disallow, so the pass waits rather than crawling blind.
// A robots.txt served as HTML is a soft 404, so it allows everything too.
/** The robots.txt policy for an origin, as it applies to our crawler. */
export async function fetchRobotsPolicy({ origin }: FetchRobotsPolicyInput): Promise<RobotsPolicy> {
  try {
    const response = await fetchPublicUrl({
      url: new URL("/robots.txt", origin),
      userAgent: COMPANY_CONTEXT_FETCH_USER_AGENT,
      acceptContentTypes: ROBOTS_CONTENT_TYPES,
    });
    if (response.body === null) return ALLOW_ALL_POLICY;
    return parseRobotsTxt({
      body: decodeFetchedPage({ bytes: response.body, headerCharset: response.charset }),
      userAgentToken: COMPANY_CONTEXT_ROBOTS_USER_AGENT_TOKEN,
    });
  } catch (error) {
    if (error instanceof PublicFetchContentTypeError) return ALLOW_ALL_POLICY;
    if (error instanceof PublicFetchHttpError) {
      if (error.retryAt !== null) throw new CompanySourceRateLimitedError(error.retryAt);
      if (error.status >= 400 && error.status < 500 && error.status !== HTTP_TOO_MANY_REQUESTS) {
        return ALLOW_ALL_POLICY;
      }
      throw new CompanySourceUnavailableError();
    }
    if (error instanceof PublicFetchTimeoutError || error instanceof PublicFetchNetworkError) {
      throw new CompanySourceUnavailableError();
    }
    throw error;
  }
}
