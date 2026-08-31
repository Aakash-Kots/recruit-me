import { Inngest } from "inngest";

// /////////////////////////////////////////////
/* Client */
// /////////////////////////////////////////////

/**
 * The Inngest client. Served by the Hono server at /api/inngest.
 * Add middleware (Sentry, send-event observability) here as the app grows —
 * the serve handler swallows thrown errors for retry semantics, so a Sentry
 * middleware is required for function failures to be reported at all.
 */
export const inngest = new Inngest({
  id: "recruit-me",
});
