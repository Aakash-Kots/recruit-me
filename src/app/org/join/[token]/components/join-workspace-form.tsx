"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { XCircle } from "@phosphor-icons/react";
import { joinWorkspace } from "@/app/org/actions";
import { StatusTone } from "@/lib/enums/status";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { AlertBanner } from "@/shared-components/alert-banner";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JoinWorkspaceFormProps = {
  token: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The one button that redeems an open join link. */
export function JoinWorkspaceForm({ token }: JoinWorkspaceFormProps) {
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);

  async function handleJoin() {
    setIsJoining(true);
    setErrorMessage(null);

    const result = await joinWorkspace({ token });
    if (!result.ok) {
      setIsJoining(false);
      setErrorMessage(result.error.message);
      return;
    }

    router.push(buildOrgRoute({ slug: result.data.slug }));
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {errorMessage ? (
        <AlertBanner tone={StatusTone.Red} icon={XCircle}>
          {errorMessage}
        </AlertBanner>
      ) : null}
      <PrimaryCtaButton
        type="button"
        className="h-9.5 w-full"
        disabled={isJoining}
        onClick={handleJoin}
      >
        {isJoining ? "Joining…" : "Join workspace"}
      </PrimaryCtaButton>
    </div>
  );
}
