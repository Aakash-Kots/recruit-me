import { beforeEach, describe, expect, test, vi } from "vitest";
import { SIGN_IN_LINK_EXPIRES_IN_MINUTES } from "@/lib/constants/auth";
import { EmailTemplateKind } from "@/lib/enums/email";
import { sendMagicLink } from "@/server/services/auth/send-magic-link";

const { sendEmailMock } = vi.hoisted(() => ({ sendEmailMock: vi.fn() }));

vi.mock("@/server/services/email/send-email", () => ({
  sendEmail: sendEmailMock,
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SIGN_IN_URL =
  "http://localhost:3000/api/auth/magic-link/verify?token=abc&callbackURL=%2Fdashboard";

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("sendMagicLink", () => {
  beforeEach(() => {
    sendEmailMock.mockReset().mockResolvedValue(undefined);
  });

  test("emails the normalised address the sign-in link template", async () => {
    await sendMagicLink({
      email: " Ada@Example.COM ",
      url: SIGN_IN_URL,
      token: "abc",
    });

    expect(sendEmailMock).toHaveBeenCalledWith({
      to: "ada@example.com",
      template: {
        kind: EmailTemplateKind.SignInLink,
        props: {
          signInUrl: SIGN_IN_URL,
          expiresInMinutes: SIGN_IN_LINK_EXPIRES_IN_MINUTES,
        },
      },
    });
  });

  test("a send failure propagates unchanged", async () => {
    const sendFailure = new Error("provider rejected the message");
    sendEmailMock.mockRejectedValue(sendFailure);

    await expect(
      sendMagicLink({
        email: "ada@example.com",
        url: SIGN_IN_URL,
        token: "abc",
      }),
    ).rejects.toBe(sendFailure);
  });
});
