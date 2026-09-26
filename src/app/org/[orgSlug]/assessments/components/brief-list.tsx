"use client";

import {
  type Icon,
  Archive,
  BookBookmark,
  CheckCircle,
  ListBullets,
  PencilSimple,
} from "@phosphor-icons/react";
import Link from "next/link";
import { useState } from "react";
import {
  ASSESSMENT_BRIEF_STATUS_LABELS,
  ASSESSMENT_BRIEF_STATUS_TONES,
  ASSESSMENT_FORMAT_LABELS,
} from "@/lib/constants/assessments";
import {
  AssessmentBriefStatus,
  AssessmentFormat,
} from "@/lib/enums/assessments";
import { ListBoxHeaderVariant, ListBoxTabKind } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import { describeBriefMeta } from "@/lib/helpers/assessments/describe-brief-meta";
import { sortBriefsByStatus } from "@/lib/helpers/assessments/sort-briefs-by-status";
import { buildOrgBriefRoute } from "@/lib/helpers/routes/build-org-route";
import type { AssessmentBriefListItem } from "@/lib/types/assessments";
import type { ListBoxTabItem } from "@/lib/types/list-box";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
  ListBoxTabs,
} from "@/shared-components/list-box";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefListProps = {
  orgSlug: string;
  briefs: AssessmentBriefListItem[];
  canEditBriefs: boolean;
};

type BriefRowProps = {
  orgSlug: string;
  brief: AssessmentBriefListItem;
  canEditBriefs: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STATUS_FILTER_ICONS: Record<AssessmentBriefStatus, Icon> = {
  [AssessmentBriefStatus.Active]: CheckCircle,
  [AssessmentBriefStatus.Draft]: PencilSimple,
  [AssessmentBriefStatus.Archived]: Archive,
};

const STATUS_FILTER_ORDER: readonly AssessmentBriefStatus[] = [
  AssessmentBriefStatus.Active,
  AssessmentBriefStatus.Draft,
  AssessmentBriefStatus.Archived,
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function BriefRow({ orgSlug, brief, canEditBriefs }: BriefRowProps) {
  return (
    <ListBoxRow isInteractive={canEditBriefs}>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {canEditBriefs ? (
            <Link
              href={buildOrgBriefRoute({ slug: orgSlug, briefId: brief.id })}
              className="focus-visible:ring-ring/50 cursor-pointer rounded-sm font-semibold outline-none hover:underline focus-visible:ring-[3px]"
            >
              {brief.title}
            </Link>
          ) : (
            <span className="font-semibold">{brief.title}</span>
          )}
          <StatusLabel
            tone={ASSESSMENT_BRIEF_STATUS_TONES[brief.status]}
            label={ASSESSMENT_BRIEF_STATUS_LABELS[brief.status]}
          />
          {brief.format === AssessmentFormat.Timed ? (
            <StatusLabel
              tone={StatusTone.Gray}
              label={ASSESSMENT_FORMAT_LABELS[AssessmentFormat.Timed]}
            />
          ) : null}
        </div>

        <span className="text-muted-foreground font-mono text-xs">
          {describeBriefMeta(brief).join(" · ")}
        </span>

        <span className="text-muted-foreground font-mono text-xs">
          {brief.issuedCount === 0
            ? "not sent yet"
            : `${brief.issuedCount} sent · ${brief.liveCount} live`}
        </span>

        {brief.templateRepositoryFullName === null ? null : (
          <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 font-mono text-xs">
            <BookBookmark aria-hidden className="size-3.5 shrink-0" />
            <span className="truncate">{brief.templateRepositoryFullName}</span>
          </span>
        )}

        {brief.stackTags.length === 0 ? null : (
          <div className="flex flex-wrap gap-1.5">
            {brief.stackTags.map((tag) => (
              <StatusLabel key={tag} tone={StatusTone.Gray} label={tag} />
            ))}
          </div>
        )}
      </div>
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's briefs in one box, filtered by status on the client. */
export function BriefList({ orgSlug, briefs, canEditBriefs }: BriefListProps) {
  const [statusFilter, setStatusFilter] =
    useState<AssessmentBriefStatus | null>(null);

  const sortedBriefs = sortBriefsByStatus(briefs);
  const visibleBriefs =
    statusFilter === null
      ? sortedBriefs
      : sortedBriefs.filter((brief) => brief.status === statusFilter);

  const tabItems: ListBoxTabItem[] = [
    {
      kind: ListBoxTabKind.Button,
      label: "All",
      count: briefs.length,
      isActive: statusFilter === null,
      icon: ListBullets,
      onSelect: () => setStatusFilter(null),
    },
    ...STATUS_FILTER_ORDER.map(
      (status): ListBoxTabItem => ({
        kind: ListBoxTabKind.Button,
        label: ASSESSMENT_BRIEF_STATUS_LABELS[status],
        count: briefs.filter((brief) => brief.status === status).length,
        isActive: statusFilter === status,
        icon: STATUS_FILTER_ICONS[status],
        onSelect: () => setStatusFilter(status),
      }),
    ),
  ];

  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <ListBoxTabs items={tabItems} />
      </ListBoxHeader>

      <ListBoxRows>
        {statusFilter !== null && visibleBriefs.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-center text-sm">
            No {ASSESSMENT_BRIEF_STATUS_LABELS[statusFilter].toLowerCase()}{" "}
            briefs
          </p>
        ) : (
          visibleBriefs.map((brief) => (
            <BriefRow
              key={brief.id}
              orgSlug={orgSlug}
              brief={brief}
              canEditBriefs={canEditBriefs}
            />
          ))
        )}
      </ListBoxRows>
    </ListBox>
  );
}
