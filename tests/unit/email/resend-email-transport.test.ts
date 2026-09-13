import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { ErrorResponse } from "resend";
import { EmailTransportKind } from "@/lib/enums/email";
import {
  EmailQuotaExceededError,
  EmailSendRejectedError,
  EmailSendTransientError,
} from "@/lib/errors/email";
import type { OutboundEmail } from "@/lib/types/email";
import { createResendEmailTransport } from "@/server/email/resend-email-transport";

const { sendMock } = vi.hoisted(() => ({ sendMock: vi.fn() }));

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: sendMock };
  },
}));

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ErrorCase = {
  label: string;
  error: ErrorResponse;
  expected: new (...args: never[]) => Error;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OUTBOUND: OutboundEmail = {
  from: "recruit-me <onboarding@resend.dev>",
  to: "candidate@example.com",
  subject: "Subject",
  html: "<p>Body</p>",
  text: "Body",
};

const QUOTA_LOG_TAG = "[email] Resend quota exceeded";

const ERROR_CASES: ErrorCase[] = [
  {
    label: "network failure (statusCode null)",
    error: { name: "application_error", statusCode: null, message: "Unable to fetch data." },
    expected: EmailSendTransientError,
  },
  {
    label: "429 rate_limit_exceeded",
    error: { name: "rate_limit_exceeded", statusCode: 429, message: "Too many requests" },
    expected: EmailSendTransientError,
  },
  {
    label: "500 internal_server_error",
    error: { name: "internal_server_error", statusCode: 500, message: "Internal error" },
    expected: EmailSendTransientError,
  },
  {
    label: "502 with an unparseable body (application_error)",
    error: { name: "application_error", statusCode: 502, message: "Bad gateway" },
    expected: EmailSendTransientError,
  },
  {
    label: "429 daily_quota_exceeded",
    error: { name: "daily_quota_exceeded", statusCode: 429, message: "Daily quota" },
    expected: EmailQuotaExceededError,
  },
  {
    label: "429 monthly_quota_exceeded",
    error: { name: "monthly_quota_exceeded", statusCode: 429, message: "Monthly quota" },
    expected: EmailQuotaExceededError,
  },
  {
    // The shape Resend actually returns for a bad key, captured from a live call.
    label: "401 validation_error (invalid API key)",
    error: { name: "validation_error", statusCode: 401, message: "API key is invalid" },
    expected: EmailSendRejectedError,
  },
  {
    label: "401 missing_api_key",
    error: { name: "missing_api_key", statusCode: 401, message: "Missing key" },
    expected: EmailSendRejectedError,
  },
  {
    label: "403 invalid_api_key",
    error: { name: "invalid_api_key", statusCode: 403, message: "Invalid key" },
    expected: EmailSendRejectedError,
  },
  {
    label: "403 invalid_from_address",
    error: { name: "invalid_from_address", statusCode: 403, message: "Unverified domain" },
    expected: EmailSendRejectedError,
  },
  {
    label: "422 validation_error",
    error: { name: "validation_error", statusCode: 422, message: "Invalid `to`" },
    expected: EmailSendRejectedError,
  },
];

// /////////////////////////////////////////////
/* Tests */
// /////////////////////////////////////////////

describe("createResendEmailTransport", () => {
  beforeEach(() => {
    sendMock.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("a successful send returns a Resend delivery carrying Resend's message id", async () => {
    sendMock.mockResolvedValue({ data: { id: "msg_123" }, error: null, headers: null });

    const delivery = await createResendEmailTransport("re_test").send(OUTBOUND);

    expect(delivery).toEqual({
      transportKind: EmailTransportKind.Resend,
      providerMessageId: "msg_123",
    });
    expect(sendMock).toHaveBeenCalledWith({
      from: OUTBOUND.from,
      to: OUTBOUND.to,
      subject: OUTBOUND.subject,
      html: OUTBOUND.html,
      text: OUTBOUND.text,
    });
  });

  test.each(ERROR_CASES)("$label throws $expected.name", async ({ error, expected }) => {
    sendMock.mockResolvedValue({ data: null, error, headers: null });

    await expect(createResendEmailTransport("re_test").send(OUTBOUND)).rejects.toThrow(expected);
  });

  test("only a quota error writes the alert log tag", async () => {
    for (const { error, expected } of ERROR_CASES) {
      vi.mocked(console.error).mockClear();
      sendMock.mockResolvedValue({ data: null, error, headers: null });

      await createResendEmailTransport("re_test").send(OUTBOUND).catch(() => undefined);

      if (expected === EmailQuotaExceededError) {
        expect(console.error).toHaveBeenCalledWith(QUOTA_LOG_TAG, {
          name: error.name,
          message: error.message,
        });
      } else {
        expect(console.error).not.toHaveBeenCalled();
      }
    }
  });
});
