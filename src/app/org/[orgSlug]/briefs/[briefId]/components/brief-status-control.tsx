"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setWorkspaceBriefStatus } from "@/app/org/[orgSlug]/actions";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefStatusControlProps = {
  organizationId: string;
  briefId: string;
  status: AssessmentBriefStatus;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Only a brief that is active can be sent to anybody, so activation is where
// the "is this finished?" checks live rather than on every save.
/** Publishes, un-publishes, or archives a brief. */
export function BriefStatusControl({
  organizationId,
  briefId,
  status,
}: BriefStatusControlProps) {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSetStatus(next: AssessmentBriefStatus) {
    setIsBusy(true);
    setErrorMessage(null);

    const result = await setWorkspaceBriefStatus({
      organizationId,
      briefId,
      status: next,
    });
    setIsBusy(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    router.refresh();
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {status === AssessmentBriefStatus.Active ? (
          <Button
            type="button"
            variant="outline"
            disabled={isBusy}
            className="cursor-pointer"
            onClick={() => handleSetStatus(AssessmentBriefStatus.Draft)}
          >
            Back to draft
          </Button>
        ) : (
          <Button
            type="button"
            disabled={isBusy}
            className="cursor-pointer"
            onClick={() => handleSetStatus(AssessmentBriefStatus.Active)}
          >
            Make active
          </Button>
        )}

        {status === AssessmentBriefStatus.Archived ? null : (
          <Button
            type="button"
            variant="ghost"
            disabled={isBusy}
            className="cursor-pointer"
            onClick={() => handleSetStatus(AssessmentBriefStatus.Archived)}
          >
            Archive
          </Button>
        )}
      </div>

      {errorMessage === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
