"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { setWorkspaceBriefStatus } from "@/app/org/[orgSlug]/actions";
import { BriefStatusMenu } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-status-menu";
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
  /** Members read the brief's Insights but can't publish, un-publish or archive it. */
  canChangeStatus: boolean;
  tabs: ReactNode | undefined;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Nothing is edited on Insights, so publishing here flips the saved text live;
// the studio's own header publishes what is on screen instead.
/** The brief's title, state and version, with Publish and the ⋯ status menu. */
export function BriefEditorHeader({
  organizationId,
  brief,
  canChangeStatus,
  tabs,
}: BriefEditorHeaderProps) {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handlePublish() {
    setIsBusy(true);
    setErrorMessage(null);

    try {
      const result = await setWorkspaceBriefStatus({
        organizationId,
        briefId: brief.id,
        status: AssessmentBriefStatus.Active,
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
          canChangeStatus ? (
            <>
              {brief.status === AssessmentBriefStatus.Draft ? (
                <Button
                  type="button"
                  disabled={isBusy}
                  className="cursor-pointer"
                  onClick={() => void handlePublish()}
                >
                  {isBusy ? "Publishing…" : "Publish"}
                </Button>
              ) : null}
              <BriefStatusMenu
                organizationId={organizationId}
                briefId={brief.id}
                status={brief.status}
              />
            </>
          ) : undefined
        }
        tabs={tabs}
      />

      {errorMessage === null ? null : (
        <AlertBanner tone={StatusTone.Red} icon={Warning}>
          {errorMessage}
        </AlertBanner>
      )}
    </div>
  );
}
