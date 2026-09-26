import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { resolveApiOrigin } from "../runtime/origins.ts";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ORIGIN_ENV_KEYS = ["RECRUIT_ME_API_URL", "RECRUIT_ME_API_ORIGIN"] as const;

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("resolveApiOrigin", () => {
  const saved = Object.fromEntries(
    ORIGIN_ENV_KEYS.map((key) => [key, process.env[key]]),
  );

  beforeEach(() => {
    for (const key of ORIGIN_ENV_KEYS) delete process.env[key];
  });

  afterEach(() => {
    for (const key of ORIGIN_ENV_KEYS) {
      const value = saved[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  test("prefers the --api flag over the env var and the baked origin", () => {
    process.env.RECRUIT_ME_API_URL = "https://env.test";
    process.env.RECRUIT_ME_API_ORIGIN = "https://baked.test";

    expect(resolveApiOrigin("https://flag.test")).toBe("https://flag.test");
  });

  test("prefers the env var over the baked origin", () => {
    process.env.RECRUIT_ME_API_URL = "https://env.test";
    process.env.RECRUIT_ME_API_ORIGIN = "https://baked.test";

    expect(resolveApiOrigin(undefined)).toBe("https://env.test");
  });

  test("falls back to the baked origin, then localhost", () => {
    process.env.RECRUIT_ME_API_ORIGIN = "https://baked.test";
    expect(resolveApiOrigin(undefined)).toBe("https://baked.test");

    delete process.env.RECRUIT_ME_API_ORIGIN;
    expect(resolveApiOrigin(undefined)).toBe("http://localhost:4000");
  });

  test("treats an empty flag as absent and strips trailing slashes", () => {
    process.env.RECRUIT_ME_API_URL = "https://env.test//";

    expect(resolveApiOrigin("")).toBe("https://env.test");
  });
});
