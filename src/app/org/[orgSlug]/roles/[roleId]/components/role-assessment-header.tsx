"use client";

import { ArrowLeft } from "@phosphor-icons/react";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  RoleAssessmentLabels,
  RoleAssessmentProgressLine,
} from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-meta";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import { buildOrgRoleAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  RoleAssessmentProgress,
  RoleAssessmentSummary,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentHeaderProps = {
  orgSlug: string;
  roleAssessment: RoleAssessmentSummary;
  progress: RoleAssessmentProgress;
  onBack: () => void;
  /** Rendered beside the progress line; null for anyone who cannot change the settings. */
  settingsAction: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The picked assessment's title and progress, under a back button to the role's assessment cards. */
export function RoleAssessmentHeader({
  orgSlug,
  roleAssessment,
  progress,
  onBack,
  settingsAction,
}: RoleAssessmentHeaderProps) {
  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={onBack}
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 flex w-fit cursor-pointer items-center gap-1.5 rounded-sm text-sm transition-colors outline-none focus-visible:ring-[3px]"
      >
        <ArrowLeft aria-hidden className="size-3.5" />
        All assessments
      </button>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Link
            href={buildOrgRoleAssessmentRoute({
              slug: orgSlug,
              roleId: roleAssessment.roleId,
              roleAssessmentId: roleAssessment.id,
            })}
            className="focus-visible:ring-ring/50 cursor-pointer truncate rounded-sm text-lg font-semibold outline-none hover:underline focus-visible:ring-[3px]"
          >
            {roleAssessment.title}
          </Link>
          <span className="text-muted-foreground font-mono text-xs">
            {describeAssessmentSettings(roleAssessment.settings).join(" · ")}
          </span>
          <RoleAssessmentLabels roleAssessment={roleAssessment} />
        </div>
        <div className="flex items-center gap-3">
          <RoleAssessmentProgressLine progress={progress} />
          {settingsAction}
        </div>
      </div>
    </div>
  );
}
