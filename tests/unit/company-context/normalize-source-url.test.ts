import { describe, expect, test } from "vitest";
import { URL_SOURCE_MAX_URL_LENGTH } from "@/lib/constants/company-context";
import { normalizeSourceUrl } from "@/lib/helpers/company-context/normalize-source-url";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("normalizeSourceUrl", () => {
  test("lower-cases the host and drops the default port and fragment", () => {
    expect(normalizeSourceUrl("HTTPS://Acme.COM:443/About#team")).toBe("https://acme.com/About");
  });

  test("gives an empty path a slash", () => {
    expect(normalizeSourceUrl("https://acme.com")).toBe("https://acme.com/");
  });

  test("keeps path case and trailing slashes", () => {
    expect(normalizeSourceUrl("https://acme.com/Blog/")).toBe("https://acme.com/Blog/");
  });

  test("strips tracking parameters and sorts the rest", () => {
    expect(
      normalizeSourceUrl("https://acme.com/post?utm_source=x&b=2&gclid=abc&a=1&UTM_Medium=y"),
    ).toBe("https://acme.com/post?a=1&b=2");
  });

  test("drops a query left empty by stripping", () => {
    expect(normalizeSourceUrl("https://acme.com/post?utm_source=x")).toBe("https://acme.com/post");
  });

  test("keeps query encoding exactly as written", () => {
    expect(normalizeSourceUrl("https://acme.com/search?q=a%20b")).toBe(
      "https://acme.com/search?q=a%20b",
    );
  });

  test("keeps a non-default port", () => {
    expect(normalizeSourceUrl("http://acme.com:8080/")).toBe("http://acme.com:8080/");
  });

  test("accepts a URL object", () => {
    expect(normalizeSourceUrl(new URL("https://acme.com/a#b"))).toBe("https://acme.com/a");
  });

  test.each([
    ["not a url"],
    ["ftp://acme.com/file"],
    ["mailto:hello@acme.com"],
    ["javascript:alert(1)"],
    ["https://user:secret@acme.com/"],
  ])("refuses %s", (raw) => {
    expect(normalizeSourceUrl(raw)).toBeNull();
  });

  test("refuses a URL longer than the limit", () => {
    expect(
      normalizeSourceUrl(`https://acme.com/${"a".repeat(URL_SOURCE_MAX_URL_LENGTH)}`),
    ).toBeNull();
  });
});
