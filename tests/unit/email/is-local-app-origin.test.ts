import { describe, expect, test } from "vitest";
import { isLocalAppOrigin } from "@/lib/helpers/email/is-local-app-origin";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("isLocalAppOrigin", () => {
  test.each([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://[::1]:3000",
    "http://app.localhost:3000",
  ])("%s is local", (appUrl) => {
    expect(isLocalAppOrigin(appUrl)).toBe(true);
  });

  test.each([
    "https://recruit-me.example",
    // Ends in the substring "localhost" without being a subdomain of it.
    "https://localhost.example.com",
    "https://mylocalhost",
  ])("%s is not local", (appUrl) => {
    expect(isLocalAppOrigin(appUrl)).toBe(false);
  });
});
