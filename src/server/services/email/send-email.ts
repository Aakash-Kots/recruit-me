import { env } from "@/env";
import { EmailTransportKind } from "@/lib/enums/email";
import { EmailNotConfiguredError } from "@/lib/errors/email";
import { isLocalAppOrigin } from "@/lib/helpers/email/is-local-app-origin";
import type { EmailDelivery, OutboundEmail, SendEmailInput } from "@/lib/types/email";
import { createConsoleEmailTransport } from "@/server/email/console-email-transport";
import type { EmailTransport } from "@/server/email/email-transport";
import { createResendEmailTransport } from "@/server/email/resend-email-transport";
import { renderEmail } from "@/server/services/email/render-email";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// One instance per kind, so a run that sends many emails builds one Resend client.
const transports = new Map<EmailTransportKind, EmailTransport>();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function memoizeTransport(kind: EmailTransportKind, create: () => EmailTransport): EmailTransport {
  const existing = transports.get(kind);
  if (existing !== undefined) return existing;

  const transport = create();
  transports.set(kind, transport);
  return transport;
}

// `env` is read inside the call, not at module scope: `next build` collects
// page data with SKIP_ENV_VALIDATION set, where RESEND_API_KEY is undefined.
function resolveEmailTransport(): EmailTransport {
  const resendApiKey = env.RESEND_API_KEY;
  if (resendApiKey !== undefined) {
    return memoizeTransport(EmailTransportKind.Resend, () =>
      createResendEmailTransport(resendApiKey),
    );
  }
  if (isLocalAppOrigin(env.BETTER_AUTH_URL)) {
    return memoizeTransport(EmailTransportKind.Console, createConsoleEmailTransport);
  }
  throw new EmailNotConfiguredError();
}

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/**
 * Render a template and deliver it through the resolved transport. One
 * provider call per invocation: no internal retry, no queue.
 */
export async function sendEmail({ to, template }: SendEmailInput): Promise<EmailDelivery> {
  const { subject, html, text } = await renderEmail(template);
  const transport = resolveEmailTransport();

  const outbound: OutboundEmail = { from: env.EMAIL_FROM, to, subject, html, text };
  return transport.send(outbound);
}
