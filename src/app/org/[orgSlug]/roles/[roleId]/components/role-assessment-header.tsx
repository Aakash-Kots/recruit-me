"use client";

import { ArrowLeft, ArrowSquareOut, RocketLaunch } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { RoleAssessmentInfoDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-info-dialog";
import { RoleAssessmentStatusSuffix } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-meta";
import { usePublishRoleAssessment } from "@/hooks/use-publish-role-assessment";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { buildOrgRoleAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  RoleAssessmentProgress,
  RoleAssessmentSummary,
} from "@/lib/types/roles";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentHeaderProps = {
  organizationId: string;
  orgSlug: string;
  roleName: string;
  roleAssessment: RoleAssessmentSummary;
  progress: RoleAssessmentProgress;
  onBack: () => void;
  /** Whether the viewer can publish a draft from here. */
  canPublish: boolean;
  /** Sits between the info and open buttons; null for anyone who cannot change the settings. */
  settingsAction: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The picked assessment takes the page title so the heading always names what
// is listed below it; the role shrinks to the way back.
/** The picked assessment as the page header, under a link back to the role's assessment cards. */
export function RoleAssessmentHeader({
  organizationId,
  orgSlug,
  roleName,
  roleAssessment,
  progress,
  onBack,
  canPublish,
  settingsAction,
}: RoleAssessmentHeaderProps) {
  const { status, publish } = usePublishRoleAssessment({ organizationId, roleAssessment });

  return (
    <div className="flex flex-col gap-2">
      <button
        type="button"
        onClick={onBack}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex w-fit min-w-0 cursor-pointer items-center gap-1.5 rounded-sm text-sm transition-colors outline-none focus-visible:ring-[3px]"
      >
        <ArrowLeft aria-hidden className="size-3.5 shrink-0" />
        <span className="truncate">{roleName}</span>
      </button>
      <PageHeader
        title={roleAssessment.title}
        titleSuffix={<RoleAssessmentStatusSuffix status={status} className="text-lg" />}
        divider={false}
        actions={
          <>
            <RoleAssessmentInfoDialog roleAssessment={roleAssessment} progress={progress} />
            {settingsAction}
            <GlassIconButton
              variant={GlassIconButtonVariant.Secondary}
              label="Open assessment"
              href={buildOrgRoleAssessmentRoute({
                slug: orgSlug,
                roleId: roleAssessment.roleId,
                roleAssessmentId: roleAssessment.id,
              })}
            >
              <ArrowSquareOut aria-hidden />
            </GlassIconButton>
            {canPublish && status === RoleAssessmentStatus.Draft ? (
              <GlassIconButton
                variant={GlassIconButtonVariant.Primary}
                label="Publish"
                onClick={publish}
              >
                <RocketLaunch aria-hidden />
              </GlassIconButton>
            ) : null}
          </>
        }
      />
    </div>
  );
}
