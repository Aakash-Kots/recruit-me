"use client";

import {
  ArrowSquareOut,
  GearSix,
  House,
  Plus,
  RocketLaunch,
  Timer,
} from "@phosphor-icons/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { RoleAssessmentStatusSuffix } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-assessment-meta";
import { usePublishRoleAssessment } from "@/hooks/use-publish-role-assessment";
import { ASSESSMENT_KIND_POLICIES } from "@/lib/constants/assessment-kinds";
import { ASSESSMENT_ENVIRONMENT_SHORT_LABELS } from "@/lib/constants/assessments";
import {
  AssessmentFormat,
  RoleAssessmentSettingsOrigin,
  RoleAssessmentStatus,
} from "@/lib/enums/assessments";
import { AvatarSize } from "@/lib/enums/avatar";
import { cn } from "@/lib/helpers/common/cn";
import { countRoleAssessmentProgress } from "@/lib/helpers/roles/count-role-assessment-progress";
import {
  buildOrgNewRoleAssessmentRoute,
  buildOrgRoleAssessmentRoute,
  buildOrgRoleAssessmentSettingsRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { RoleCandidatePerson } from "@/lib/types/role-candidates";
import type {
  RoleAssessmentProgress,
  RoleAssessmentSummary,
  RoleGridCandidate,
} from "@/lib/types/roles";
import { AvatarGroup, AvatarGroupCount } from "@/shadcn-components/avatar";
import { Button } from "@/shadcn-components/button";
import { UserAvatar } from "@/shared-components/user-avatar";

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
  /** Whether the viewer can add, configure and publish assessments. */
  canManage: boolean;
};

type AssessmentCardProps = {
  organizationId: string;
  orgSlug: string;
  roleAssessment: RoleAssessmentSummary;
  progress: RoleAssessmentProgress;
  /** Everyone sent this assessment, in the grid's order. */
  people: RoleCandidatePerson[];
  canManage: boolean;
  onSelect: () => void;
};

type CardFrameProps = {
  title: string;
  isDraft: boolean;
  onSelect: () => void;
  children: ReactNode;
};

type CardTitleRowProps = {
  orgSlug: string;
  roleAssessment: RoleAssessmentSummary;
  status: RoleAssessmentStatus;
  hasSettings: boolean;
};

type LiveCardBodyProps = {
  roleAssessment: RoleAssessmentSummary;
  progress: RoleAssessmentProgress;
  people: RoleCandidatePerson[];
};

type DraftCardBodyProps = {
  editorHref: string;
  hasBrief: boolean;
  canManage: boolean;
  onPublish: () => void;
};

type ProgressSegmentsProps = {
  progress: RoleAssessmentProgress;
};

type CandidateAvatarStackProps = {
  people: RoleCandidatePerson[];
};

type AddAssessmentTileProps = {
  orgSlug: string;
  roleId: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MAX_STACKED_AVATARS = 4;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// The whole card opens the assessment's candidates through a button stretched
// under the content; its links and buttons sit above it, since a control nested in a button is invalid.
function CardFrame({ title, isDraft, onSelect, children }: CardFrameProps) {
  return (
    <div
      className={cn(
        "hover:border-primary/40 relative flex h-full flex-col gap-3 rounded-xl border p-4 transition-colors",
        isDraft ? "border-border border-dashed" : "bg-card border-border shadow-sm",
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-label={`Show candidates: ${title}`}
        className="focus-visible:ring-ring/50 absolute inset-0 cursor-pointer rounded-xl outline-none focus-visible:ring-[3px]"
      />
      <div className="pointer-events-none relative flex h-full flex-col gap-3">{children}</div>
    </div>
  );
}

function CardTitleRow({ orgSlug, roleAssessment, status, hasSettings }: CardTitleRowProps) {
  return (
    <div className="flex items-start justify-between gap-2">
      <span className="flex min-w-0 items-baseline gap-1.5 pt-0.5">
        <span className="truncate text-sm font-semibold">{roleAssessment.title}</span>
        <RoleAssessmentStatusSuffix status={status} className="text-xs" />
      </span>
      <div className="pointer-events-auto -mt-1 -mr-1 flex shrink-0 items-center gap-0.5">
        {hasSettings ? (
          <Link
            href={buildOrgRoleAssessmentSettingsRoute({
              slug: orgSlug,
              roleId: roleAssessment.roleId,
              roleAssessmentId: roleAssessment.id,
              from: RoleAssessmentSettingsOrigin.Role,
            })}
            aria-label={`Settings: ${roleAssessment.title}`}
            title="Settings"
            className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 cursor-pointer rounded-sm p-1 outline-none focus-visible:ring-[3px]"
          >
            <GearSix aria-hidden className="size-4" />
          </Link>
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

// Submitted work fills from the left in full colour, work still under way
// follows it fainter, and attempts that ended unsubmitted trail in grey.
function ProgressSegments({ progress }: ProgressSegmentsProps) {
  const closedCount = progress.sentCount - progress.openCount - progress.submittedCount;
  const segments = [
    { key: "submitted", count: progress.submittedCount, className: "bg-primary" },
    { key: "open", count: progress.openCount, className: "bg-primary/35" },
    { key: "closed", count: closedCount, className: "bg-muted-foreground/30" },
  ].filter((segment) => segment.count > 0);

  return (
    <div className="flex flex-col gap-1.5">
      <div aria-hidden className="bg-muted flex h-1.5 w-full gap-px overflow-hidden rounded-full">
        {segments.map((segment) => (
          <div
            key={segment.key}
            className={cn("h-full basis-0", segment.className)}
            style={{ flexGrow: segment.count }}
          />
        ))}
      </div>
      <span className="text-muted-foreground text-xs tabular-nums">
        {progress.sentCount === 0 ? (
          "Not sent to anyone yet"
        ) : (
          <>
            <span className="text-foreground font-medium">
              {progress.submittedCount}/{progress.sentCount}
            </span>{" "}
            submitted
            {progress.openCount > 0 ? ` · ${progress.openCount} working` : null}
          </>
        )}
      </span>
    </div>
  );
}

function CandidateAvatarStack({ people }: CandidateAvatarStackProps) {
  if (people.length === 0) return null;
  const hiddenCount = people.length - MAX_STACKED_AVATARS;

  return (
    <AvatarGroup className="*:data-[slot=avatar]:ring-card">
      {people.slice(0, MAX_STACKED_AVATARS).map((person) => (
        <UserAvatar
          key={person.candidateProfileId}
          name={person.name}
          image={person.image}
          size={AvatarSize.Sm}
        />
      ))}
      {hiddenCount > 0 ? (
        <AvatarGroupCount className="ring-card size-6 text-[10px]">+{hiddenCount}</AvatarGroupCount>
      ) : null}
    </AvatarGroup>
  );
}

function LiveCardBody({ roleAssessment, progress, people }: LiveCardBodyProps) {
  const { settings } = roleAssessment;
  const isTimed = settings.format === AssessmentFormat.Timed && settings.timeLimitMinutes !== null;
  const FormatIcon = isTimed ? Timer : House;

  return (
    <>
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs">
        <FormatIcon aria-hidden className="size-3.5 shrink-0" />
        {isTimed ? `${settings.timeLimitMinutes}m` : `~${settings.expectedHours}h`}
        {" · "}
        {settings.environment === null
          ? ASSESSMENT_KIND_POLICIES[settings.kind].label
          : ASSESSMENT_ENVIRONMENT_SHORT_LABELS[settings.environment]}
      </span>
      <div className="mt-auto flex flex-col gap-3">
        <ProgressSegments progress={progress} />
        <CandidateAvatarStack people={people} />
      </div>
    </>
  );
}

// A draft has nobody on it yet, so its card is about the next step: an empty
// brief cannot be published, so writing it comes first.
function DraftCardBody({ editorHref, hasBrief, canManage, onPublish }: DraftCardBodyProps) {
  return (
    <>
      <span className="text-muted-foreground text-xs">
        {hasBrief ? "Brief written, ready to publish" : "Brief not written yet"}
      </span>
      {canManage ? (
        <div className="pointer-events-auto mt-auto flex items-center gap-2">
          <Button asChild size="sm" variant={hasBrief ? "outline" : "default"}>
            <Link href={editorHref}>{hasBrief ? "Edit brief" : "Write brief"}</Link>
          </Button>
          {hasBrief ? (
            <Button size="sm" onClick={onPublish}>
              <RocketLaunch aria-hidden />
              Publish
            </Button>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function AssessmentCard({
  organizationId,
  orgSlug,
  roleAssessment,
  progress,
  people,
  canManage,
  onSelect,
}: AssessmentCardProps) {
  const { status, publish } = usePublishRoleAssessment({ organizationId, roleAssessment });
  const isDraft = status === RoleAssessmentStatus.Draft;

  return (
    <CardFrame title={roleAssessment.title} isDraft={isDraft} onSelect={onSelect}>
      <CardTitleRow
        orgSlug={orgSlug}
        roleAssessment={roleAssessment}
        status={status}
        // An archived assessment takes no new sends, so there is nothing to configure.
        hasSettings={canManage && status !== RoleAssessmentStatus.Archived}
      />
      {isDraft ? (
        <DraftCardBody
          editorHref={buildOrgRoleAssessmentRoute({
            slug: orgSlug,
            roleId: roleAssessment.roleId,
            roleAssessmentId: roleAssessment.id,
          })}
          hasBrief={roleAssessment.hasBrief}
          canManage={canManage}
          onPublish={publish}
        />
      ) : (
        <LiveCardBody roleAssessment={roleAssessment} progress={progress} people={people} />
      )}
    </CardFrame>
  );
}

function AddAssessmentTile({ orgSlug, roleId }: AddAssessmentTileProps) {
  return (
    <Link
      href={buildOrgNewRoleAssessmentRoute({ slug: orgSlug, roleId })}
      className="border-border text-muted-foreground hover:border-primary/40 hover:text-foreground focus-visible:ring-ring/50 flex min-h-24 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px]"
    >
      <Plus aria-hidden className="size-4" />
      Add assessment
    </Link>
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
          people={candidates
            .filter((entry) =>
              entry.cells.some(
                (cell) => cell.roleAssessmentId === roleAssessment.id && cell.assessment !== null,
              ),
            )
            .map((entry) => entry.candidate)}
          canManage={canManage}
          onSelect={() => onSelectRoleAssessment(roleAssessment.id)}
        />
      ))}
      {canManage ? (
        <AddAssessmentTile orgSlug={orgSlug} roleId={roleId} />
      ) : null}
    </div>
  );
}
