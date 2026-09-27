"use client";

import { Warning } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { setWorkspaceRoleAssessmentStatus } from "@/app/org/[orgSlug]/actions";
import { RoleAssessmentStatusMenu } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-status-menu";
import {
  ROLE_ASSESSMENT_STATUS_LABELS,
  ROLE_ASSESSMENT_STATUS_TONES,
} from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { Button } from "@/shadcn-components/button";
import { AlertBanner } from "@/shared-components/alert-banner";
import { PageHeader } from "@/shared-components/page-header";
import { StatePill } from "@/shared-components/state-pill";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentEditorHeaderProps = {
  organizationId: string;
  roleAssessment: RoleAssessmentSummary;
  /** Members read the Insights but can't publish, un-publish or archive it. */
  canChangeStatus: boolean;
  tabs: ReactNode | undefined;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Nothing is edited on Insights, so publishing here flips the saved text live;
// the studio's own header publishes what is on screen instead.
/** The role assessment's title, state and version, with Publish and the ⋯ status menu. */
export function RoleAssessmentEditorHeader({
  organizationId,
  roleAssessment,
  canChangeStatus,
  tabs,
}: RoleAssessmentEditorHeaderProps) {
  const router = useRouter();
  const [isBusy, setIsBusy] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handlePublish() {
    setIsBusy(true);
    setErrorMessage(null);

    try {
      const result = await setWorkspaceRoleAssessmentStatus({
        organizationId,
        roleAssessmentId: roleAssessment.id,
        status: RoleAssessmentStatus.Active,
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
        title={roleAssessment.title}
        state={
          <>
            <StatePill
              tone={ROLE_ASSESSMENT_STATUS_TONES[roleAssessment.status]}
              label={ROLE_ASSESSMENT_STATUS_LABELS[roleAssessment.status]}
            />
            <span className="text-muted-foreground font-mono text-sm">
              v{roleAssessment.version}
            </span>
          </>
        }
        actions={
          canChangeStatus ? (
            <>
              {roleAssessment.status === RoleAssessmentStatus.Draft ? (
                <Button
                  type="button"
                  disabled={isBusy}
                  className="cursor-pointer"
                  onClick={() => void handlePublish()}
                >
                  {isBusy ? "Publishing…" : "Publish"}
                </Button>
              ) : null}
              <RoleAssessmentStatusMenu
                organizationId={organizationId}
                roleAssessmentId={roleAssessment.id}
                status={roleAssessment.status}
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
