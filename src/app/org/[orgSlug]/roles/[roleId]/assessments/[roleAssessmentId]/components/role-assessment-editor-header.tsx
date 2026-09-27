"use client";

import type { ReactNode } from "react";
import { setWorkspaceRoleAssessmentStatus } from "@/app/org/[orgSlug]/actions";
import { RoleAssessmentStatusMenu } from "@/app/org/[orgSlug]/roles/[roleId]/assessments/[roleAssessmentId]/components/role-assessment-status-menu";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import {
  ROLE_ASSESSMENT_STATUS_LABELS,
  ROLE_ASSESSMENT_STATUS_TONES,
} from "@/lib/constants/assessments";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import type { RoleAssessmentSummary } from "@/lib/types/roles";
import { PageHeader } from "@/shared-components/page-header";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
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
      state={
        <>
          <StatePill
            tone={ROLE_ASSESSMENT_STATUS_TONES[status]}
            label={ROLE_ASSESSMENT_STATUS_LABELS[status]}
          />
          <span className="text-muted-foreground font-mono text-sm">
            v{roleAssessment.version}
          </span>
        </>
      }
      actions={
        canChangeStatus ? (
          <>
            {status === RoleAssessmentStatus.Draft ? (
              <PrimaryCtaButton
                type="button"
                className="cursor-pointer"
                onClick={() => handleStatusChange(RoleAssessmentStatus.Active)}
              >
                Publish
              </PrimaryCtaButton>
            ) : null}
            <RoleAssessmentStatusMenu
              status={status}
              onStatusChange={handleStatusChange}
            />
          </>
        ) : undefined
      }
      tabs={tabs}
    />
  );
}
