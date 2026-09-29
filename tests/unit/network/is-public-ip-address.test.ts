import { describe, expect, test } from "vitest";
import { isPublicIpAddress } from "@/server/lib/network/is-public-ip-address";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isPublicIpAddress", () => {
  test.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.31.255.255",
    "192.168.0.1",
    "169.254.169.254",
    "100.100.100.200",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "fe80::1",
    "fe80::1%eth0",
    "fd00:ec2::254",
    "::ffff:127.0.0.1",
    "::ffff:a9fe:a9fe",
    "64:ff9b::a9fe:a9fe",
    "2002:7f00:1::",
    "2001:db8::1",
  ])("blocks %s", (address) => {
    expect(isPublicIpAddress(address)).toBe(false);
  });

  test.each(["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111", "172.32.0.1", "::ffff:8.8.8.8"])(
    "allows %s",
    (address) => {
      expect(isPublicIpAddress(address)).toBe(true);
    },
  );

  test.each(["", "example.com", "999.1.1.1", "1.2.3", "::gg", "not an address"])(
    "rejects %j",
    (address) => {
      expect(isPublicIpAddress(address)).toBe(false);
    },
  );
});
