import type { EmailDelivery, OutboundEmail } from "@/lib/types/email";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The seam keeps the Resend SDK out of services and lets a local stack print
// emails through the same call.
/** One way to deliver a rendered email. */
export type EmailTransport = {
  send: (email: OutboundEmail) => Promise<EmailDelivery>;
};
