"use client";

import { RocketLaunch } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { setWorkspaceRoleAssessmentStatus } from "@/app/org/[orgSlug]/actions";
import { RoleAssessmentStatusMenu } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-status-menu";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import {
  ROLE_ASSESSMENT_STATUS_LABELS,
  ROLE_ASSESSMENT_STATUS_TONES,
} from "@/lib/constants/assessments";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentEditorHeaderProps = {
  organizationId: string;
  roleAssessment: RoleAssessmentSummary;
  /** Members read the Insights but can't publish, un-publish or archive it. */
  canChangeStatus: boolean;
  /** False where the page's own form publishes, so Publish can't skip its unsaved edits. */
  hasPublishButton: boolean;
  tabs: ReactNode | undefined;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Nothing is edited on Candidates or Insights, so publishing there flips the
// saved text live; the editor's form publishes what is on screen instead.
/** The role assessment's title, state and version, with Publish and the ⋯ status menu. */
export function RoleAssessmentEditorHeader({
  organizationId,
  roleAssessment,
  canChangeStatus,
  hasPublishButton,
  tabs,
}: RoleAssessmentEditorHeaderProps) {
  const { state: status, commit } = useOptimisticAction(roleAssessment.status);

  function handleStatusChange(next: RoleAssessmentStatus) {
    commit({
      apply: () => next,
      action: () =>
        setWorkspaceRoleAssessmentStatus({
          organizationId,
          roleAssessmentId: roleAssessment.id,
          status: next,
        }),
    });
  }

  return (
    <PageHeader
      title={roleAssessment.title}
      status={{
        tone: ROLE_ASSESSMENT_STATUS_TONES[status],
        label: ROLE_ASSESSMENT_STATUS_LABELS[status],
      }}
      meta={
        <span className="font-mono text-xs">v{roleAssessment.version}</span>
      }
      actions={
        canChangeStatus ? (
          <>
            {hasPublishButton && status === RoleAssessmentStatus.Draft ? (
              <GlassIconButton
                variant={GlassIconButtonVariant.Primary}
                label="Publish"
                onClick={() => handleStatusChange(RoleAssessmentStatus.Active)}
              >
                <RocketLaunch aria-hidden />
              </GlassIconButton>
            ) : null}
            <RoleAssessmentStatusMenu
              status={status}
              onStatusChange={handleStatusChange}
            />
          </>
        ) : undefined
      }
      tabs={tabs}
      isSticky
    />
  );
}
