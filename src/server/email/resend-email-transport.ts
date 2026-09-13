import { Resend, type ErrorResponse } from "resend";
import { EmailTransportKind } from "@/lib/enums/email";
import {
  EmailQuotaExceededError,
  EmailSendRejectedError,
  EmailSendTransientError,
} from "@/lib/errors/email";
import type { OutboundEmail, EmailDelivery } from "@/lib/types/email";
import type { EmailTransport } from "@/server/email/email-transport";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// The class is the retry signal; the only log line is `[email] Resend quota exceeded`,
// the tag a host log alert matches. sendEmail never retries, the caller's backoff does.
/** Translate a Resend `error` into the domain error its retriability means. */
function toEmailSendError(error: ErrorResponse): Error {
  const { name, message, statusCode } = error;

  // Also a 429, but resets at UTC midnight (daily) or the next month: no retry, alert.
  if (name === "daily_quota_exceeded" || name === "monthly_quota_exceeded") {
    console.error("[email] Resend quota exceeded", { name, message });
    return new EmailQuotaExceededError(message);
  }
  // The SDK's translation of a fetch rejection (DNS, reset, timeout): retry within seconds.
  if (statusCode === null) return new EmailSendTransientError(message);
  // Over the 10 requests/second team limit; `retry-after` is about a second: retry shortly.
  if (name === "rate_limit_exceeded") return new EmailSendTransientError(message);
  // Resend-side failure: retry with backoff, seconds to minutes.
  if (statusCode >= 500) return new EmailSendTransientError(message);

  // Bad key, unverified sender or invalid payload: the same request fails again, no retry.
  return new EmailSendRejectedError(message);
}

// /////////////////////////////////////////////
/* Transport */
// /////////////////////////////////////////////

/** The Resend implementation of the email transport seam. */
export function createResendEmailTransport(apiKey: string): EmailTransport {
  const resend = new Resend(apiKey);

  return {
    send: async ({ from, to, subject, html, text }: OutboundEmail): Promise<EmailDelivery> => {
      // No try/catch: the SDK never throws for a send failure, it returns
      // `{ error }` with `statusCode: null` for the network case above.
      const { data, error } = await resend.emails.send({ from, to, subject, html, text });
      if (error !== null) throw toEmailSendError(error);

      return { transportKind: EmailTransportKind.Resend, providerMessageId: data.id };
    },
  };
}
