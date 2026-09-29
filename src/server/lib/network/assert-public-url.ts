import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import {
  PUBLIC_FETCH_ALLOWED_PORTS,
  PUBLIC_FETCH_BLOCKED_HOSTNAME_SUFFIXES,
} from "@/lib/constants/public-fetch";
import { PublicUrlBlockedError } from "@/lib/errors/public-fetch";
import { isPublicIpAddress } from "@/server/lib/network/is-public-ip-address";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ALLOWED_PROTOCOLS = ["http:", "https:"];
const UNRESOLVABLE_DNS_CODES = ["ENOTFOUND", "ENODATA"];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function isBlockedHostname(hostname: string): boolean {
  return PUBLIC_FETCH_BLOCKED_HOSTNAME_SUFFIXES.some((suffix) =>
    suffix.startsWith(".") ? hostname.endsWith(suffix) : hostname === suffix,
  );
}

function isUnresolvableHostError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    UNRESOLVABLE_DNS_CODES.includes(error.code)
  );
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The WHATWG parser has already turned 2130706433, 0x7f.1 and 127.1 into
// 127.0.0.1, so an IP-literal check here sees the canonical form.
/** Throw PublicUrlBlockedError unless every address the URL can reach is a public host on a web port. */
export async function assertPublicUrl(url: URL): Promise<void> {
  if (!ALLOWED_PROTOCOLS.includes(url.protocol)) throw new PublicUrlBlockedError();
  if (url.username !== "" || url.password !== "") throw new PublicUrlBlockedError();
  if (url.port !== "" && !PUBLIC_FETCH_ALLOWED_PORTS.includes(url.port)) {
    throw new PublicUrlBlockedError();
  }

  const hostname = url.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (hostname === "" || isBlockedHostname(hostname)) throw new PublicUrlBlockedError();
  if (isIP(hostname) !== 0) {
    if (!isPublicIpAddress(hostname)) throw new PublicUrlBlockedError();
    return;
  }

  const addresses = await lookup(hostname, { all: true, verbatim: true }).catch(
    (error: unknown) => {
      if (isUnresolvableHostError(error)) {
        throw new PublicUrlBlockedError("This address could not be resolved");
      }
      throw error;
    },
  );
  // One private record in a mixed answer is enough: the runtime may pick it.
  if (addresses.length === 0 || addresses.some(({ address }) => !isPublicIpAddress(address))) {
    throw new PublicUrlBlockedError();
  }
}
