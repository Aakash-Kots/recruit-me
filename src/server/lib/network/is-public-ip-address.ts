import { BlockList, isIP } from "node:net";
import {
  PUBLIC_FETCH_BLOCKED_IPV4_CIDRS,
  PUBLIC_FETCH_BLOCKED_IPV6_CIDRS,
} from "@/lib/constants/public-fetch";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const IPV6_HEXTET_COUNT = 8;
const IPV4_MAPPED_PREFIX = [0, 0, 0, 0, 0, 0xffff];
const NAT64_PREFIX = [0x64, 0xff9b, 0, 0, 0, 0];
const SIX_TO_FOUR_HEXTET = 0x2002;

const blockedRanges = buildBlockList();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function buildBlockList(): BlockList {
  const list = new BlockList();
  const ranges = [
    ...PUBLIC_FETCH_BLOCKED_IPV4_CIDRS.map((cidr) => ({ cidr, type: "ipv4" as const })),
    ...PUBLIC_FETCH_BLOCKED_IPV6_CIDRS.map((cidr) => ({ cidr, type: "ipv6" as const })),
  ];
  for (const { cidr, type } of ranges) {
    const [network = "", prefix = ""] = cidr.split("/");
    list.addSubnet(network, Number(prefix), type);
  }
  return list;
}

function toHextets(groups: string): number[] {
  if (groups === "") return [];
  return groups.split(":").flatMap((group) => {
    if (!group.includes(".")) return [Number.parseInt(group, 16)];
    const [a = 0, b = 0, c = 0, d = 0] = group.split(".").map(Number);
    return [(a << 8) | b, (c << 8) | d];
  });
}

// Only called on addresses net.isIP accepted, so the shape is already valid.
function expandIpv6(address: string): number[] {
  const [head = "", tail] = address.split("::");
  const headHextets = toHextets(head);
  if (tail === undefined) return headHextets;
  const tailHextets = toHextets(tail);
  const gap = IPV6_HEXTET_COUNT - headHextets.length - tailHextets.length;
  return [...headHextets, ...Array<number>(gap).fill(0), ...tailHextets];
}

function toDottedQuad(high: number, low: number): string {
  return [high >> 8, high & 0xff, low >> 8, low & 0xff].join(".");
}

function hasPrefix(hextets: number[], prefix: number[]): boolean {
  return prefix.every((value, index) => hextets[index] === value);
}

// Mapped, NAT64 and 6to4 addresses all reach an IPv4 host, so that host is what
// gets checked; BlockList's own mapped-address matching is not relied on.
function readEmbeddedIpv4(address: string): string | null {
  const hextets = expandIpv6(address);
  if (hasPrefix(hextets, IPV4_MAPPED_PREFIX) || hasPrefix(hextets, NAT64_PREFIX)) {
    return toDottedQuad(hextets[6] ?? 0, hextets[7] ?? 0);
  }
  if (hextets[0] === SIX_TO_FOUR_HEXTET) {
    return toDottedQuad(hextets[1] ?? 0, hextets[2] ?? 0);
  }
  return null;
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Whether an address is a public unicast host a server may connect to; anything unparseable is not. */
export function isPublicIpAddress(address: string): boolean {
  const [bareAddress = ""] = address.split("%");
  const family = isIP(bareAddress);
  if (family === 4) return !blockedRanges.check(bareAddress, "ipv4");
  if (family !== 6) return false;
  if (blockedRanges.check(bareAddress, "ipv6")) return false;

  const embeddedIpv4 = readEmbeddedIpv4(bareAddress.toLowerCase());
  return embeddedIpv4 === null || !blockedRanges.check(embeddedIpv4, "ipv4");
}
