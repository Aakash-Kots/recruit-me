"use client";

import { useState, useTransition } from "react";
import { EnvelopeSimple, XCircle } from "@phosphor-icons/react";
import { requestLoginSignInLink } from "@/app/(auth)/actions";
import { useCountdown } from "@/hooks/use-countdown";
import {
  AUTH_FALLBACK_ERROR_MESSAGE,
  SIGN_IN_LINK_ACCOUNT_NOT_FOUND_MESSAGE,
  SIGN_IN_LINK_RESEND_COOLDOWN_SECONDS,
  SIGN_IN_LINK_RESEND_LABEL,
  SIGN_IN_LINK_RESEND_PENDING_LABEL,
  SIGN_IN_LINK_RESEND_WAIT_LABEL,
  SIGN_IN_LINK_SENT_EXPIRY,
  SIGN_IN_LINK_SENT_LEAD,
  SIGN_IN_LINK_SENT_TITLE,
} from "@/lib/constants/auth";
import { AUTH_FORM_PASSWORD_SWITCH_LABEL } from "@/lib/constants/auth-form";
import { SignInLinkRequestOutcome } from "@/lib/enums/auth";
import { StatusTone } from "@/lib/enums/status";
import { formatCountdown } from "@/lib/helpers/common/format-countdown";
import { AlertBanner } from "@/shared-components/alert-banner";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SignInLinkSentPanelProps = {
  email: string;
  /** Safe destination the emailed link signs the reader in to. */
  callbackPath: string;
  onUsePassword: (email: string) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** What the card shows once a sign-in link is on its way: the address, a resend countdown and a way back. */
export function SignInLinkSentPanel({
  email,
  callbackPath,
  onUsePassword,
}: SignInLinkSentPanelProps) {
  const { remainingSeconds, restart } = useCountdown({
    durationSeconds: SIGN_IN_LINK_RESEND_COOLDOWN_SECONDS,
  });
  const [isResending, startResend] = useTransition();
  const [resendError, setResendError] = useState<string | null>(null);

  function handleResendLink() {
    setResendError(null);
    startResend(async () => {
      const result = await requestLoginSignInLink({ email, callbackPath }).catch(
        () => null,
      );

      if (result === null) {
        setResendError(AUTH_FALLBACK_ERROR_MESSAGE);
      } else if (!result.ok) {
        setResendError(result.error.message);
      } else if (result.data === SignInLinkRequestOutcome.AccountNotFound) {
        setResendError(SIGN_IN_LINK_ACCOUNT_NOT_FOUND_MESSAGE);
      } else {
        restart();
      }
    });
  }

  const isCoolingDown = remainingSeconds > 0;

  return (
    <div className="flex flex-col gap-3">
      <span
        aria-hidden
        className="bg-accent text-accent-foreground grid size-10 place-items-center rounded-full"
      >
        <EnvelopeSimple className="size-5" />
      </span>

      <div role="status" className="flex flex-col gap-1">
        <h2 className="text-base font-semibold">{SIGN_IN_LINK_SENT_TITLE}</h2>
        <p className="text-muted-foreground text-sm text-pretty">
          {SIGN_IN_LINK_SENT_LEAD}{" "}
          <strong className="text-foreground font-semibold break-words">
            {email}
          </strong>
          . {SIGN_IN_LINK_SENT_EXPIRY}
        </p>
      </div>

      {resendError === null ? null : (
        <AlertBanner tone={StatusTone.Red} icon={XCircle}>
          {resendError}
        </AlertBanner>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isCoolingDown || isResending}
          onClick={handleResendLink}
        >
          {isResending
            ? SIGN_IN_LINK_RESEND_PENDING_LABEL
            : isCoolingDown
              ? `${SIGN_IN_LINK_RESEND_WAIT_LABEL} ${formatCountdown(remainingSeconds)}`
              : SIGN_IN_LINK_RESEND_LABEL}
        </Button>
        <Button
          type="button"
          variant="link"
          className="h-auto p-0"
          onClick={() => onUsePassword(email)}
        >
          {AUTH_FORM_PASSWORD_SWITCH_LABEL}
        </Button>
      </div>
    </div>
  );
}
