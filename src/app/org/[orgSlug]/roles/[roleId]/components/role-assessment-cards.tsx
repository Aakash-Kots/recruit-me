"use client";

import { ArrowSquareOut, GearSix, Plus } from "@phosphor-icons/react";
import Link from "next/link";
import { AddRoleAssessmentDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/add-role-assessment-dialog";
import {
  RoleAssessmentLabels,
  RoleAssessmentProgressLine,
} from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-meta";
import { RoleAssessmentSettingsDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-settings-dialog";
import { describeAssessmentSettings } from "@/lib/helpers/assessments/describe-assessment-settings";
import { cn } from "@/lib/helpers/common/cn";
import { countRoleAssessmentProgress } from "@/lib/helpers/roles/count-role-assessment-progress";
import { RoleAssessmentStatus } from "@/lib/enums/assessments";
import { buildOrgRoleAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  RoleAssessmentProgress,
  RoleAssessmentSummary,
  RoleGridCandidate,
} from "@/lib/types/roles";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAssessmentCardsProps = {
  organizationId: string;
  orgSlug: string;
  roleId: string;
  roleAssessments: RoleAssessmentSummary[];
  /** Every candidate on the role, whatever the filter, so counts stay put. */
  candidates: RoleGridCandidate[];
  onSelectRoleAssessment: (roleAssessmentId: string) => void;
  /** Whether the viewer can add assessments and change their settings. */
  canManage: boolean;
};

type AssessmentCardProps = {
  organizationId: string;
  orgSlug: string;
  roleAssessment: RoleAssessmentSummary;
  progress: RoleAssessmentProgress;
  canManage: boolean;
  onSelect: () => void;
};

type AddAssessmentTileProps = {
  organizationId: string;
  orgSlug: string;
  roleId: string;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The whole card opens the assessment's candidates, so its links sit beside the
// button rather than inside it: a control nested in a button is invalid and swallows its own clicks.
function AssessmentCard({
  organizationId,
  orgSlug,
  roleAssessment,
  progress,
  canManage,
  onSelect,
}: AssessmentCardProps) {
  // An archived assessment takes no new sends, so there is nothing to configure.
  const hasSettings = canManage && roleAssessment.status !== RoleAssessmentStatus.Archived;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={onSelect}
        className={cn(
          "bg-card border-border hover:border-primary/40 focus-visible:ring-ring/50 flex h-full w-full cursor-pointer flex-col items-start gap-1.5 rounded-xl border p-4 text-left shadow-sm transition-colors outline-none focus-visible:ring-[3px]",
          hasSettings ? "pr-18" : "pr-11",
        )}
      >
        <span className="w-full truncate text-sm font-semibold">
          {roleAssessment.title}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground font-mono text-xs">
            {describeAssessmentSettings(roleAssessment.settings).join(" · ")}
          </span>
          <RoleAssessmentLabels roleAssessment={roleAssessment} />
        </span>
        <RoleAssessmentProgressLine progress={progress} />
      </button>
      <div className="absolute top-3 right-3 flex items-center gap-1">
        {hasSettings ? (
          <RoleAssessmentSettingsDialog
            organizationId={organizationId}
            roleAssessment={roleAssessment}
            trigger={
              <button
                type="button"
                aria-label={`Settings: ${roleAssessment.title}`}
                title="Settings"
                className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 cursor-pointer rounded-sm p-1 outline-none focus-visible:ring-[3px]"
              >
                <GearSix aria-hidden className="size-4" />
              </button>
            }
          />
        ) : null}
        <Link
          href={buildOrgRoleAssessmentRoute({
            slug: orgSlug,
            roleId: roleAssessment.roleId,
            roleAssessmentId: roleAssessment.id,
          })}
          aria-label={`Open assessment: ${roleAssessment.title}`}
          title="Open assessment"
          className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 cursor-pointer rounded-sm p-1 outline-none focus-visible:ring-[3px]"
        >
          <ArrowSquareOut aria-hidden className="size-4" />
        </Link>
      </div>
    </div>
  );
}

function AddAssessmentTile({
  organizationId,
  orgSlug,
  roleId,
}: AddAssessmentTileProps) {
  return (
    <AddRoleAssessmentDialog
      organizationId={organizationId}
      orgSlug={orgSlug}
      roleId={roleId}
      trigger={
        <button
          type="button"
          className="border-border text-muted-foreground hover:border-primary/40 hover:text-foreground focus-visible:ring-ring/50 flex min-h-24 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px]"
        >
          <Plus aria-hidden className="size-4" />
          Add assessment
        </button>
      }
    />
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A role's assessments as cards, one each even when there is only one, each opening its candidates. */
export function RoleAssessmentCards({
  organizationId,
  orgSlug,
  roleId,
  roleAssessments,
  candidates,
  onSelectRoleAssessment,
  canManage,
}: RoleAssessmentCardsProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {roleAssessments.map((roleAssessment) => (
        <AssessmentCard
          key={roleAssessment.id}
          organizationId={organizationId}
          orgSlug={orgSlug}
          roleAssessment={roleAssessment}
          progress={countRoleAssessmentProgress({
            candidates,
            roleAssessmentId: roleAssessment.id,
          })}
          canManage={canManage}
          onSelect={() => onSelectRoleAssessment(roleAssessment.id)}
        />
      ))}
      {canManage ? (
        <AddAssessmentTile organizationId={organizationId} orgSlug={orgSlug} roleId={roleId} />
      ) : null}
    </div>
  );
}
