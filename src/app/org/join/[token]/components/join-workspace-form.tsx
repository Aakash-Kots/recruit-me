"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Warning } from "@phosphor-icons/react";
import { joinWorkspace } from "@/app/org/actions";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";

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
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}
      <Button
        type="button"
        className="cursor-pointer"
        disabled={isJoining}
        onClick={handleJoin}
      >
        {isJoining ? "Joining…" : "Join workspace"}
      </Button>
    </div>
  );
}
