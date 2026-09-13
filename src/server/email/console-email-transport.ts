import { EmailTransportKind } from "@/lib/enums/email";
import type { EmailDelivery, OutboundEmail } from "@/lib/types/email";
import type { EmailTransport } from "@/server/email/email-transport";

// /////////////////////////////////////////////
/* Transport */
// /////////////////////////////////////////////

// Prints the text part, not the HTML: the text part already carries the link,
// which is the one thing a developer reading a terminal needs.
/** The local-stack transport: prints the email instead of sending it. */
export function createConsoleEmailTransport(): EmailTransport {
  return {
    send: ({ to, from, subject, text }: OutboundEmail): Promise<EmailDelivery> => {
      console.info(`[email] to=${to} from=${from} subject=${subject}\n\n${text}`);
      return Promise.resolve({
        transportKind: EmailTransportKind.Console,
        providerMessageId: null,
      });
    },
  };
}
