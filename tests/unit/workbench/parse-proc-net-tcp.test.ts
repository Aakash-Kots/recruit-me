import { describe, expect, test } from "vitest";
import { parseProcNetTcp } from "@/lib/helpers/workbench/parse-proc-net-tcp";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Two listeners and one established connection: `1F90` is 8080, `1538` is 5432,
// and the `01` row is a live connection the parser must drop.
const PROC_NET_TCP = [
  "  sl  local_address rem_address   st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode",
  "   0: 00000000:1F90 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 54321 1 0000000000000000 100 0 0 10 0",
  "   1: 0100007F:1538 00000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 99999 1 0000000000000000 100 0 0 10 0",
  "   2: 0100007F:C1B0 0100007F:1538 01 00000000:00000000 00:00000000 00000000  1000        0 11111 1 0000000000000000 100 0 0 10 0",
  "",
].join("\n");

// The unspecified address, loopback, and an IPv4-mapped `::ffff:10.0.0.5`, so
// every branch of the IPv6 decoder is exercised. `2328` is 9000.
const PROC_NET_TCP6 = [
  "  sl  local_address                         remote_address                        st tx_queue rx_queue tr tm->when retrnsmt   uid  timeout inode",
  "   0: 00000000000000000000000000000000:1F90 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 77777 1 0000000000000000 100 0 0 10 0",
  "   1: 00000000000000000000000001000000:1538 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 88888 1 0000000000000000 100 0 0 10 0",
  "   2: 0000000000000000FFFF00000500000A:2328 00000000000000000000000000000000:0000 0A 00000000:00000000 00:00000000 00000000  1000        0 66666 1 0000000000000000 100 0 0 10 0",
  "",
].join("\n");

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("parseProcNetTcp", () => {
  // The header row and any non-LISTEN state are dropped, so only the two
  // listening sockets survive.
  test("only LISTEN rows are kept, with their little-endian ports decoded", () => {
    expect(parseProcNetTcp(PROC_NET_TCP)).toEqual([
      { port: 8080, address: "0.0.0.0", inode: "54321" },
      { port: 5432, address: "127.0.0.1", inode: "99999" },
    ]);
  });

  test("IPv6 unspecified and loopback addresses decode to their short forms", () => {
    const sockets = parseProcNetTcp(PROC_NET_TCP6);
    expect(sockets[0]).toEqual({ port: 8080, address: "::", inode: "77777" });
    expect(sockets[1]).toEqual({ port: 5432, address: "::1", inode: "88888" });
  });

  // A dev server on tcp6 often reports an IPv4-mapped bind; it must read back as
  // the dotted IPv4 the bind-scope classifier expects.
  test("an IPv4-mapped IPv6 address decodes to dotted IPv4", () => {
    const sockets = parseProcNetTcp(PROC_NET_TCP6);
    expect(sockets[2]).toEqual({ port: 9000, address: "10.0.0.5", inode: "66666" });
  });

  test("an empty dump has no sockets", () => {
    expect(parseProcNetTcp("")).toEqual([]);
  });
});
