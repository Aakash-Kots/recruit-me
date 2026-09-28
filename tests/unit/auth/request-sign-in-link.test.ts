import { beforeEach, describe, expect, test, vi } from "vitest";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { RateLimiterRes } from "rate-limiter-flexible";
import { AppRoute } from "@/lib/enums/routes";
import {
  SignInLinkAccountNotFoundError,
  SignInLinkRateLimitError,
} from "@/lib/errors/auth";
import { requestSignInLink } from "@/server/services/auth/request-sign-in-link";

const { consumeMock, selectMock, whereMock, lookupRows, signInMagicLinkMock } =
  vi.hoisted(() => {
    const lookupRows: { current: { id: string }[] } = { current: [] };
    const whereMock = vi.fn(() => ({
      limit: vi.fn(async () => lookupRows.current),
    }));
    return {
      consumeMock: vi.fn(),
      lookupRows,
      whereMock,
      selectMock: vi.fn(() => ({ from: () => ({ where: whereMock }) })),
      signInMagicLinkMock: vi.fn(),
    };
  });

vi.mock("rate-limiter-flexible", () => ({
  RateLimiterRedis: class {
    consume = consumeMock;
  },
  RateLimiterMemory: class {},
  RateLimiterRes: class {
    msBeforeNext = 60_000;
  },
}));

vi.mock("@/server/redis", () => ({ redis: {} }));

vi.mock("@/server/db/client", () => ({ db: { select: selectMock } }));

vi.mock("@/server/auth-config", () => ({
  auth: { api: { signInMagicLink: signInMagicLinkMock } },
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EXISTING_USER_ROWS = [{ id: "user_1" }];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function readLookupEmail(): unknown {
  const [condition] = whereMock.mock.lastCall as unknown as [SQL];
  return new PgDialect().sqlToQuery(condition).params[0];
}

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("requestSignInLink", () => {
  beforeEach(() => {
    consumeMock.mockReset().mockResolvedValue(undefined);
    selectMock.mockClear();
    whereMock.mockClear();
    signInMagicLinkMock.mockReset().mockResolvedValue({ status: true });
    lookupRows.current = EXISTING_USER_ROWS;
  });

  test("normalises the email for the limiter key, the lookup, and the link", async () => {
    await requestSignInLink({
      email: "  Ada@Example.COM ",
      callbackPath: AppRoute.Dashboard,
    });

    expect(consumeMock).toHaveBeenCalledWith("ada@example.com");
    expect(readLookupEmail()).toBe("ada@example.com");
    expect(signInMagicLinkMock.mock.lastCall?.[0].body.email).toBe(
      "ada@example.com",
    );
  });

  test("consumes the limit before looking the account up", async () => {
    await requestSignInLink({
      email: "ada@example.com",
      callbackPath: AppRoute.Dashboard,
    });

    const [consumeOrder] = consumeMock.mock.invocationCallOrder;
    const [selectOrder] = selectMock.mock.invocationCallOrder;
    expect(consumeOrder).toBeLessThan(selectOrder ?? 0);
  });

  test("a spent budget throws a rate limit without a lookup or a link", async () => {
    consumeMock.mockRejectedValue(new RateLimiterRes());

    await expect(
      requestSignInLink({
        email: "ada@example.com",
        callbackPath: AppRoute.Dashboard,
      }),
    ).rejects.toThrow(SignInLinkRateLimitError);
    expect(selectMock).not.toHaveBeenCalled();
    expect(signInMagicLinkMock).not.toHaveBeenCalled();
  });

  test("a limiter failure that is not a spent budget propagates as-is", async () => {
    const storeFailure = new Error("redis unreachable");
    consumeMock.mockRejectedValue(storeFailure);

    await expect(
      requestSignInLink({
        email: "ada@example.com",
        callbackPath: AppRoute.Dashboard,
      }),
    ).rejects.toBe(storeFailure);
  });

  test("an unknown email throws account-not-found and issues no link", async () => {
    lookupRows.current = [];

    await expect(
      requestSignInLink({
        email: "nobody@example.com",
        callbackPath: AppRoute.Dashboard,
      }),
    ).rejects.toThrow(SignInLinkAccountNotFoundError);
    expect(signInMagicLinkMock).not.toHaveBeenCalled();
  });

  test("an existing account is issued one link carrying the destination both ways", async () => {
    await requestSignInLink({
      email: "ada@example.com",
      callbackPath: "/dashboard/assessments/abc",
    });

    expect(signInMagicLinkMock).toHaveBeenCalledOnce();
    const [request] = signInMagicLinkMock.mock.lastCall ?? [];
    expect(request.body).toEqual({
      email: "ada@example.com",
      callbackURL: "/dashboard/assessments/abc",
      errorCallbackURL: "/login?callbackURL=%2Fdashboard%2Fassessments%2Fabc",
    });
    expect(request.headers).toBeInstanceOf(Headers);
  });

  test.each(["//evil.com", "https://evil.com"])(
    "a hostile callback path %s falls back to the welcome picker",
    async (callbackPath) => {
      await requestSignInLink({ email: "ada@example.com", callbackPath });

      const [request] = signInMagicLinkMock.mock.lastCall ?? [];
      expect(request.body.callbackURL).toBe(AppRoute.Welcome);
      expect(request.body.errorCallbackURL).toBe(AppRoute.Login);
    },
  );

  test("a failure to issue the link propagates", async () => {
    const issueFailure = new Error("verification insert failed");
    signInMagicLinkMock.mockRejectedValue(issueFailure);

    await expect(
      requestSignInLink({
        email: "ada@example.com",
        callbackPath: AppRoute.Dashboard,
      }),
    ).rejects.toBe(issueFailure);
  });
});
