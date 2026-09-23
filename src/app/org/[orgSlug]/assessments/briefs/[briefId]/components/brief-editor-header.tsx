"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setWorkspaceBriefStatus } from "@/app/org/[orgSlug]/actions";
import {
  ASSESSMENT_BRIEF_STATUS_LABELS,
  ASSESSMENT_BRIEF_STATUS_TONES,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import { Button } from "@/shadcn-components/button";
import { AlertBanner } from "@/shared-components/alert-banner";
import { PageHeader } from "@/shared-components/page-header";
import { StatePill } from "@/shared-components/state-pill";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefEditorHeaderProps = {
  organizationId: string;
  brief: AssessmentBriefSummary;
};

type BriefStatusActionsProps = {
  status: AssessmentBriefStatus;
  isBusy: boolean;
  onSetStatus: (next: AssessmentBriefStatus) => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function BriefStatusActions({
  status,
  isBusy,
  onSetStatus,
}: BriefStatusActionsProps) {
  return (
    <>
      {status === AssessmentBriefStatus.Active ? (
        <Button
          type="button"
          variant="outline"
          disabled={isBusy}
          className="cursor-pointer"
          onClick={() => onSetStatus(AssessmentBriefStatus.Draft)}
        >
          Back to draft
        </Button>
      ) : (
        <Button
          type="button"
          disabled={isBusy}
          className="cursor-pointer"
          onClick={() => onSetStatus(AssessmentBriefStatus.Active)}
        >
          Make active
        </Button>
      )}

      {status === AssessmentBriefStatus.Archived ? null : (
        <Button
          type="button"
          variant="danger"
          disabled={isBusy}
          className="cursor-pointer"
          onClick={() => onSetStatus(AssessmentBriefStatus.Archived)}
        >
          Archive
        </Button>
      )}
    </>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Only a brief that is active can be sent to anybody, so activation is where
// the "is this finished?" checks live rather than on every save.
/** The brief's title, state and version, with the buttons that publish, un-publish or archive it. */
export function BriefEditorHeader({
  organizationId,
  brief,
}: BriefEditorHeaderProps) {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleSetStatus(next: AssessmentBriefStatus) {
    setIsBusy(true);
    setErrorMessage(null);

    try {
      const result = await setWorkspaceBriefStatus({
        organizationId,
        briefId: brief.id,
        status: next,
      });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }

      router.refresh();
    } catch {
      setErrorMessage(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
    } finally {
      setIsBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title={brief.title}
        state={
          <>
            <StatePill
              tone={ASSESSMENT_BRIEF_STATUS_TONES[brief.status]}
              label={ASSESSMENT_BRIEF_STATUS_LABELS[brief.status]}
            />
            <span className="text-muted-foreground font-mono text-sm">
              v{brief.version}
            </span>
          </>
        }
        actions={
          <BriefStatusActions
            status={brief.status}
            isBusy={isBusy}
            onSetStatus={handleSetStatus}
          />
        }
      />

      {errorMessage === null ? null : (
        <AlertBanner tone={StatusTone.Red} icon={Warning}>
          {errorMessage}
        </AlertBanner>
      )}
    </div>
  );
}
