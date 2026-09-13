import { SIGN_IN_LINK_EXPIRES_IN_MINUTES } from "@/lib/constants/auth";
import { EmailTemplateKind } from "@/lib/enums/email";
import { normalizeEmailAddress } from "@/lib/helpers/auth/normalize-email-address";
import type { SendMagicLinkInput } from "@/lib/types/auth";
import { sendEmail } from "@/server/services/email/send-email";

// /////////////////////////////////////////////
/* Service */
// /////////////////////////////////////////////

/** Email a sign-in link the magic-link plugin just issued. */
export async function sendMagicLink({
  email,
  url,
}: SendMagicLinkInput): Promise<void> {
  await sendEmail({
    to: normalizeEmailAddress(email),
    template: {
      kind: EmailTemplateKind.SignInLink,
      props: {
        signInUrl: url,
        expiresInMinutes: SIGN_IN_LINK_EXPIRES_IN_MINUTES,
      },
    },
  });
}
