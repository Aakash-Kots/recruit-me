import { beforeEach, describe, expect, test, vi } from "vitest";
import { z } from "zod/v4";
import { createAuthenticatedAction } from "@/server/action-helpers";

const { getUserMock } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
}));

vi.mock("server-only", () => ({}));

vi.mock("@/server/auth", () => ({
  getUser: getUserMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PORTFOLIO_LINK_MESSAGE = "That does not look like a portfolio link";

const PORTFOLIO_LINK_SCHEMA = z.object({
  label: z.string().min(1, "Give the link a name"),
  url: z.url(PORTFOLIO_LINK_MESSAGE),
});

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("createAuthenticatedAction", () => {
  beforeEach(() => {
    getUserMock.mockReset().mockResolvedValue({ id: "user-1" });
  });

  test("a validation failure carries the schema's message, not the issue JSON", async () => {
    const savePortfolioLink = createAuthenticatedAction({
      schema: PORTFOLIO_LINK_SCHEMA,
      handler: async ({ input }) => input,
    });

    const result = await savePortfolioLink({ label: "Portfolio", url: "not a url" });

    expect(result).toEqual({
      ok: false,
      error: { code: "VALIDATION_ERROR", message: PORTFOLIO_LINK_MESSAGE },
    });
  });

  test("with several failures, every issue's message is named", async () => {
    const savePortfolioLink = createAuthenticatedAction({
      schema: PORTFOLIO_LINK_SCHEMA,
      handler: async ({ input }) => input,
    });

    const result = await savePortfolioLink({ label: "", url: "not a url" });

    expect(result).toEqual({
      ok: false,
      error: {
        code: "VALIDATION_ERROR",
        message: `Give the link a name. ${PORTFOLIO_LINK_MESSAGE}`,
      },
    });
  });

  test("valid input reaches the handler", async () => {
    const savePortfolioLink = createAuthenticatedAction({
      schema: PORTFOLIO_LINK_SCHEMA,
      handler: async ({ input }) => input.label,
    });

    const result = await savePortfolioLink({
      label: "Portfolio",
      url: "https://example.com/portfolio",
    });

    expect(result).toEqual({ ok: true, data: "Portfolio" });
  });
});
