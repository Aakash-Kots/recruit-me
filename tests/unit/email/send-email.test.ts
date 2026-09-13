import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { EmailTemplateKind, EmailTransportKind } from "@/lib/enums/email";
import { EmailNotConfiguredError } from "@/lib/errors/email";
import type { SendEmailInput } from "@/lib/types/email";
import { sendEmail } from "@/server/services/email/send-email";

const { mockEnv, sendMock } = vi.hoisted(() => ({
  mockEnv: {
    RESEND_API_KEY: undefined as string | undefined,
    BETTER_AUTH_URL: "http://localhost:3000",
    EMAIL_FROM: "recruit-me <onboarding@resend.dev>",
  },
  sendMock: vi.fn(),
}));

vi.mock("@/env", () => ({ env: mockEnv }));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMock };
  },
}));

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const INPUT: SendEmailInput = {
  to: "candidate@example.com",
  template: {
    kind: EmailTemplateKind.SignInLink,
    props: { signInUrl: "http://localhost:3000/login", expiresInMinutes: 15 },
  },
};

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("sendEmail", () => {
  beforeEach(() => {
    sendMock.mockReset();
    vi.spyOn(console, "info").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("a key sends through Resend, even on a localhost origin", async () => {
    Object.assign(mockEnv, { RESEND_API_KEY: "re_test", BETTER_AUTH_URL: "http://localhost:3000" });
    sendMock.mockResolvedValue({ data: { id: "msg_123" }, error: null, headers: null });

    const delivery = await sendEmail(INPUT);

    expect(delivery).toEqual({
      transportKind: EmailTransportKind.Resend,
      providerMessageId: "msg_123",
    });
    expect(sendMock).toHaveBeenCalledOnce();
    expect(console.info).not.toHaveBeenCalled();
  });

  test("no key on a localhost origin prints the email instead of sending it", async () => {
    Object.assign(mockEnv, { RESEND_API_KEY: undefined, BETTER_AUTH_URL: "http://localhost:3000" });

    const delivery = await sendEmail(INPUT);

    expect(delivery).toEqual({ transportKind: EmailTransportKind.Console, providerMessageId: null });
    expect(sendMock).not.toHaveBeenCalled();
    expect(console.info).toHaveBeenCalledWith(
      expect.stringContaining("http://localhost:3000/login"),
    );
  });

  test("no key on a public origin throws and neither sends nor prints", async () => {
    Object.assign(mockEnv, {
      RESEND_API_KEY: undefined,
      BETTER_AUTH_URL: "https://recruit-me.example",
    });

    await expect(sendEmail(INPUT)).rejects.toThrow(EmailNotConfiguredError);
    expect(sendMock).not.toHaveBeenCalled();
    expect(console.info).not.toHaveBeenCalled();
  });
});
