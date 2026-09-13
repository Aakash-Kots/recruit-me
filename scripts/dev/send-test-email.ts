import { parseArgs } from "node:util";
import { env } from "@/env";
import { EmailTemplateKind } from "@/lib/enums/email";
import { sendEmail } from "@/server/services/email/send-email";

// Checks the transport, sender domain and rendering before any product flow
// depends on them. Usage: bun scripts/dev/send-test-email.ts --to=<address>

// Copy only: the URL below is a dummy `/login` link, not a real sign-in token.
const SIGN_IN_LINK_EXPIRES_IN_MINUTES = 15;

const { values } = parseArgs({
  options: { to: { type: "string" } },
  strict: true,
});

if (values.to === undefined) {
  console.error("Usage: bun scripts/dev/send-test-email.ts --to=<address>");
  process.exit(1);
}

try {
  const delivery = await sendEmail({
    to: values.to,
    template: {
      kind: EmailTemplateKind.SignInLink,
      props: {
        signInUrl: `${env.BETTER_AUTH_URL}/login`,
        expiresInMinutes: SIGN_IN_LINK_EXPIRES_IN_MINUTES,
      },
    },
  });
  console.log(delivery);
} catch (error) {
  console.error(error instanceof Error ? error.constructor.name : "Unknown error", error);
  process.exit(1);
}
