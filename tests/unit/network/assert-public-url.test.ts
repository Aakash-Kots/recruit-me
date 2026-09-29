import { beforeEach, describe, expect, test, vi } from "vitest";
import { PublicUrlBlockedError } from "@/lib/errors/public-fetch";
import { assertPublicUrl } from "@/server/lib/network/assert-public-url";

const lookupMock = vi.hoisted(() => vi.fn());

vi.mock("node:dns/promises", () => ({ lookup: lookupMock }));

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function resolvesTo(...addresses: string[]): void {
  lookupMock.mockResolvedValue(
    addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })),
  );
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("assertPublicUrl", () => {
  beforeEach(() => {
    lookupMock.mockReset();
    resolvesTo("93.184.216.34");
  });

  test("allows a public https URL", async () => {
    await expect(assertPublicUrl(new URL("https://example.com/about"))).resolves.toBeUndefined();
  });

  test.each(["ftp://example.com/", "file:///etc/passwd", "javascript:alert(1)"])(
    "blocks the %s scheme",
    async (url) => {
      await expect(assertPublicUrl(new URL(url))).rejects.toBeInstanceOf(PublicUrlBlockedError);
    },
  );

  test("blocks credentials in the URL", async () => {
    await expect(assertPublicUrl(new URL("https://user:pw@example.com/"))).rejects.toBeInstanceOf(
      PublicUrlBlockedError,
    );
  });

  test("blocks a non-web port", async () => {
    await expect(assertPublicUrl(new URL("http://example.com:8080/"))).rejects.toBeInstanceOf(
      PublicUrlBlockedError,
    );
  });

  test.each([
    "http://2130706433/",
    "http://0x7f.1/",
    "http://127.1/",
    "http://[::ffff:127.0.0.1]/",
    "http://169.254.169.254/latest/meta-data",
  ])("blocks the loopback or metadata literal %s", async (url) => {
    await expect(assertPublicUrl(new URL(url))).rejects.toBeInstanceOf(PublicUrlBlockedError);
    expect(lookupMock).not.toHaveBeenCalled();
  });

  test.each([
    "http://localhost/",
    "http://api.localhost/",
    "http://foo.internal/",
    "http://localhost./",
  ])("blocks %s without a lookup", async (url) => {
    await expect(assertPublicUrl(new URL(url))).rejects.toBeInstanceOf(PublicUrlBlockedError);
    expect(lookupMock).not.toHaveBeenCalled();
  });

  test("blocks a hostname whose answer mixes public and private records", async () => {
    resolvesTo("93.184.216.34", "10.0.0.5");
    await expect(assertPublicUrl(new URL("https://rebind.example/"))).rejects.toBeInstanceOf(
      PublicUrlBlockedError,
    );
  });

  test("blocks an unresolvable hostname with its own message", async () => {
    lookupMock.mockRejectedValue(
      Object.assign(new Error("getaddrinfo ENOTFOUND"), { code: "ENOTFOUND" }),
    );
    await expect(assertPublicUrl(new URL("https://nowhere.example/"))).rejects.toThrow(
      "could not be resolved",
    );
  });

  test("rethrows a transient DNS failure so it is retried", async () => {
    const transient = Object.assign(new Error("getaddrinfo EAI_AGAIN"), { code: "EAI_AGAIN" });
    lookupMock.mockRejectedValue(transient);
    await expect(assertPublicUrl(new URL("https://flaky.example/"))).rejects.toBe(transient);
  });
});
