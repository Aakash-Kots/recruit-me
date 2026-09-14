import type { ProcListeningSocket } from "@/lib/types/workbench";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The kernel prints TCP states as two hex digits; `0A` is TCP_LISTEN, the only
// state a server accepting connections sits in.
const LISTEN_STATE = "0A";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Each 32-bit word in /proc is printed as the host-order u32, so on a little-
// endian box its four bytes are reversed from network order; undo that per word.
/** Turn one 8-hex `%08X` word into its four network-order byte strings. */
function toNetworkOrderBytes(word: string): string[] {
  return [
    word.slice(6, 8),
    word.slice(4, 6),
    word.slice(2, 4),
    word.slice(0, 2),
  ];
}

/** Decode an 8-hex IPv4 local address into dotted-decimal. */
function decodeIpv4(hex: string): string {
  return toNetworkOrderBytes(hex)
    .map((byte) => parseInt(byte, 16))
    .join(".");
}

// Only the two forms the bind-scope classifier needs are rendered precisely:
// the unspecified address, loopback, and IPv4-mapped; anything else is joined
// uncompressed, which still classifies as a reachable all-interfaces bind.
/** Decode a 32-hex IPv6 local address into a classifiable string. */
function decodeIpv6(hex: string): string {
  const bytes = [0, 8, 16, 24].flatMap((offset) =>
    toNetworkOrderBytes(hex.slice(offset, offset + 8)),
  );
  const isZero = (from: number, to: number) =>
    bytes.slice(from, to).every((byte) => byte === "00");

  if (isZero(0, 16)) return "::";
  if (isZero(0, 15) && bytes[15] === "01") return "::1";
  if (isZero(0, 10) && bytes[10] === "ff" && bytes[11] === "ff") {
    return bytes
      .slice(12, 16)
      .map((byte) => parseInt(byte, 16))
      .join(".");
  }
  return bytes
    .map((byte, index) => (index % 2 === 0 ? `:${byte}` : byte))
    .join("")
    .slice(1);
}

// The kernel prints these bytes in uppercase, but the IPv6 decoder matches the
// `ff` of an IPv4-mapped address in lowercase, so normalise before dispatching.
/** Decode a `/proc` hex local address, dispatching on IPv4 vs IPv6 width. */
function decodeAddress(hex: string): string {
  const lower = hex.toLowerCase();
  return lower.length === 8 ? decodeIpv4(lower) : decodeIpv6(lower);
}

// A pure parser over `/proc/net/tcp{,6}` rather than `ss -ltnp`: iproute2 is not
// guaranteed in the base image, and text-over-fixtures is unit-testable.
/** Read one `/proc/net/tcp{,6}` dump into its listening sockets, dropping every other row. */
export function parseProcNetTcp(contents: string): ProcListeningSocket[] {
  const sockets: ProcListeningSocket[] = [];
  for (const line of contents.split("\n")) {
    const fields = line.trim().split(/\s+/);
    // The header row and any short line lack the inode column at index 9.
    if (fields.length < 10 || fields[3] !== LISTEN_STATE) continue;
    const local = fields[1];
    const inode = fields[9];
    if (local === undefined || inode === undefined) continue;
    const [addressHex, portHex] = local.split(":");
    if (addressHex === undefined || portHex === undefined) continue;
    sockets.push({
      port: parseInt(portHex, 16),
      address: decodeAddress(addressHex),
      inode,
    });
  }
  return sockets;
}
