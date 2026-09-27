"use client";

import { ArrowSquareOut, Plus } from "@phosphor-icons/react";
import Link from "next/link";
import { AddRoleAssessmentDialog } from "@/app/org/[orgSlug]/roles/[roleId]/components/add-role-assessment-dialog";
import { ASSESSMENT_BRIEF_STATUS_LABELS } from "@/lib/constants/assessments";
import { AssessmentBriefStatus } from "@/lib/enums/assessments";
import { StatusTone } from "@/lib/enums/status";
import { describeBriefTimeBudget } from "@/lib/helpers/assessments/describe-brief-meta";
import { cn } from "@/lib/helpers/common/cn";
import { countRoleBriefProgress } from "@/lib/helpers/roles/count-role-brief-progress";
import { buildOrgBriefRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentBriefSummary } from "@/lib/types/assessments";
import type {
  RoleBriefColumn,
  RoleBriefProgress,
  RoleGridCandidate,
} from "@/lib/types/roles";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleBriefCardsProps = {
  organizationId: string;
  orgSlug: string;
  roleId: string;
  briefs: RoleBriefColumn[];
  /** Every candidate on the role, whatever the tab or filter, so counts stay put. */
  candidates: RoleGridCandidate[];
  selectedBriefId: string;
  onSelectBrief: (briefId: string) => void;
  /** Briefs a manager could add; null for anyone who cannot add one. */
  availableBriefs: AssessmentBriefSummary[] | null;
};

type BriefLabelsProps = {
  column: RoleBriefColumn;
};

type BriefProgressLineProps = {
  progress: RoleBriefProgress;
};

type SingleBriefLineProps = {
  orgSlug: string;
  column: RoleBriefColumn;
  progress: RoleBriefProgress;
};

type BriefCardProps = {
  orgSlug: string;
  column: RoleBriefColumn;
  progress: RoleBriefProgress;
  isSelected: boolean;
  onSelect: () => void;
};

type AddAssessmentTileProps = {
  organizationId: string;
  orgSlug: string;
  roleId: string;
  availableBriefs: AssessmentBriefSummary[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function BriefLabels({ column }: BriefLabelsProps) {
  return (
    <>
      {column.brief.status === AssessmentBriefStatus.Draft ? (
        <StatusLabel
          tone={StatusTone.Gray}
          label={ASSESSMENT_BRIEF_STATUS_LABELS[column.brief.status]}
        />
      ) : null}
      {column.isAttached ? null : <StatusLabel tone={StatusTone.Gray} label="Not on role" />}
    </>
  );
}

function BriefProgressLine({ progress }: BriefProgressLineProps) {
  return (
    <span className="text-muted-foreground font-mono text-xs">
      {progress.sentCount} sent · {progress.openCount} open · {progress.submittedCount} submitted
    </span>
  );
}

function SingleBriefLine({ orgSlug, column, progress }: SingleBriefLineProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Link
          href={buildOrgBriefRoute({ slug: orgSlug, briefId: column.brief.id })}
          className="focus-visible:ring-ring/50 cursor-pointer truncate rounded-sm font-semibold outline-none hover:underline focus-visible:ring-[3px]"
        >
          {column.brief.title}
        </Link>
        <span className="text-muted-foreground font-mono text-xs">
          {describeBriefTimeBudget(column.brief).join(" · ")}
        </span>
        <BriefLabels column={column} />
      </div>
      <BriefProgressLine progress={progress} />
    </div>
  );
}

// The whole card selects, so the brief link sits beside the button rather than
// inside it: a link nested in a button is invalid and swallows its own clicks.
function BriefCard({ orgSlug, column, progress, isSelected, onSelect }: BriefCardProps) {
  return (
    <div className="relative">
      <button
        type="button"
        aria-pressed={isSelected}
        onClick={onSelect}
        className={cn(
          "bg-card focus-visible:ring-ring/50 flex h-full w-full cursor-pointer flex-col items-start gap-1.5 rounded-xl border p-4 pr-11 text-left shadow-sm transition-colors outline-none focus-visible:ring-[3px]",
          isSelected
            ? "border-primary ring-primary ring-1"
            : "border-border hover:border-primary/40",
        )}
      >
        <span className="w-full truncate text-sm font-semibold">{column.brief.title}</span>
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground font-mono text-xs">
            {describeBriefTimeBudget(column.brief).join(" · ")}
          </span>
          <BriefLabels column={column} />
        </span>
        <BriefProgressLine progress={progress} />
      </button>
      <Link
        href={buildOrgBriefRoute({ slug: orgSlug, briefId: column.brief.id })}
        aria-label={`Open brief: ${column.brief.title}`}
        title="Open brief"
        className="text-muted-foreground hover:text-foreground focus-visible:ring-ring/50 absolute top-3 right-3 cursor-pointer rounded-sm p-1 outline-none focus-visible:ring-[3px]"
      >
        <ArrowSquareOut aria-hidden className="size-4" />
      </Link>
    </div>
  );
}

function AddAssessmentTile({
  organizationId,
  orgSlug,
  roleId,
  availableBriefs,
}: AddAssessmentTileProps) {
  return (
    <AddRoleAssessmentDialog
      organizationId={organizationId}
      orgSlug={orgSlug}
      roleId={roleId}
      availableBriefs={availableBriefs}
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

// A role with one assessment gets a single line rather than a lone card: with
// nothing to choose between, a selectable card would only be noise.
/** A role's assessments: one line for a single brief, or selectable cards for several. */
export function RoleBriefCards({
  organizationId,
  orgSlug,
  roleId,
  briefs,
  candidates,
  selectedBriefId,
  onSelectBrief,
  availableBriefs,
}: RoleBriefCardsProps) {
  const [onlyColumn] = briefs;
  if (briefs.length === 1 && onlyColumn !== undefined) {
    return (
      <SingleBriefLine
        orgSlug={orgSlug}
        column={onlyColumn}
        progress={countRoleBriefProgress({ candidates, briefId: onlyColumn.brief.id })}
      />
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {briefs.map((column) => (
        <BriefCard
          key={column.brief.id}
          orgSlug={orgSlug}
          column={column}
          progress={countRoleBriefProgress({ candidates, briefId: column.brief.id })}
          isSelected={column.brief.id === selectedBriefId}
          onSelect={() => onSelectBrief(column.brief.id)}
        />
      ))}
      {availableBriefs === null ? null : (
        <AddAssessmentTile
          organizationId={organizationId}
          orgSlug={orgSlug}
          roleId={roleId}
          availableBriefs={availableBriefs}
        />
      )}
    </div>
  );
}
