import type { Icon } from "@phosphor-icons/react";
import {
  ArrowUUpLeft,
  CheckCircle,
  Tray,
  XCircle,
} from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReopenLeadButton } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/closed/components/reopen-lead-button";
import {
  LEAD_STATUS_LABELS,
  LEAD_STATUS_TONES,
  LEAD_TERMINAL_STATUSES,
} from "@/lib/constants/leads";
import { AvatarSize } from "@/lib/enums/avatar";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { LeadStatus } from "@/lib/enums/leads";
import { ListBoxHeaderVariant, ListBoxTabKind } from "@/lib/enums/list-box";
import { OrgSection } from "@/lib/enums/organizations";
import { PipelineView } from "@/lib/enums/pipelines";
import { PipelineNotFoundError } from "@/lib/errors/pipelines";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import {
  buildOrgLeadRoute,
  buildOrgPipelineRoute,
  buildOrgRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { BreadcrumbItem } from "@/lib/types/breadcrumbs";
import type { ClosedLead } from "@/lib/types/leads";
import { Button } from "@/shadcn-components/button";
import { requireWorkspace } from "@/server/organizations";
import { loadClosedLeads } from "@/server/services/leads/load-closed-leads";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
  ListBoxTabs,
} from "@/shared-components/list-box";
import { PageHeader } from "@/shared-components/page-header";
import { StatusLabel } from "@/shared-components/status-label";
import { UserAvatar } from "@/shared-components/user-avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClosedLeadsPanelProps = {
  orgSlug: string;
  pipelineId: string;
  /** Straight off the URL, so it is narrowed here rather than trusted. */
  rawStatus: string | undefined;
};

type ClosedLeadFilter = {
  /** Null is the unfiltered "All" view. */
  status: LeadStatus | null;
  icon: Icon;
};

type BuildFilterHrefInput = {
  orgSlug: string;
  pipelineId: string;
  status: LeadStatus | null;
};

type ClosedLeadListBoxProps = {
  organizationId: string;
  orgSlug: string;
  pipelineId: string;
  leads: ClosedLead[];
  selected: LeadStatus | null;
};

type ClosedLeadRowProps = {
  organizationId: string;
  orgSlug: string;
  lead: ClosedLead;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CLOSED_LEAD_FILTERS: readonly ClosedLeadFilter[] = [
  { status: null, icon: Tray },
  { status: LeadStatus.Hired, icon: CheckCircle },
  { status: LeadStatus.Rejected, icon: XCircle },
  { status: LeadStatus.Withdrawn, icon: ArrowUUpLeft },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The path of this list filtered to one outcome, or to all of them. */
function buildFilterHref({
  orgSlug,
  pipelineId,
  status,
}: BuildFilterHrefInput): string {
  const base = buildOrgPipelineRoute({
    slug: orgSlug,
    pipelineId,
    view: PipelineView.Closed,
  });
  return status === null ? base : `${base}?status=${status}`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ClosedLeadRow({
  organizationId,
  orgSlug,
  lead,
}: ClosedLeadRowProps) {
  return (
    <ListBoxRow isInteractive>
      <UserAvatar
        name={lead.candidate.name}
        image={lead.candidate.image}
        size={AvatarSize.Md}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={buildOrgLeadRoute({ slug: orgSlug, leadId: lead.leadId })}
            className="hover:text-primary focus-visible:ring-ring/50 cursor-pointer truncate rounded-sm text-sm font-semibold outline-none focus-visible:ring-[3px]"
          >
            {lead.candidate.name}
          </Link>
          <StatusLabel
            tone={LEAD_STATUS_TONES[lead.status]}
            label={LEAD_STATUS_LABELS[lead.status]}
          />
        </div>
        <span className="text-muted-foreground truncate text-xs">
          was in {lead.stageName ?? "a removed stage"} · Closed{" "}
          {formatCalendarDate(lead.closedAt)}
        </span>
      </div>
      <ReopenLeadButton organizationId={organizationId} leadId={lead.leadId} />
    </ListBoxRow>
  );
}

// The counts come from the loaded list, so every tab agrees with the rows.
function ClosedLeadListBox({
  organizationId,
  orgSlug,
  pipelineId,
  leads,
  selected,
}: ClosedLeadListBoxProps) {
  const visible =
    selected === null
      ? leads
      : leads.filter((lead) => lead.status === selected);

  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <ListBoxTabs
          items={CLOSED_LEAD_FILTERS.map((filter) => ({
            kind: ListBoxTabKind.Link,
            label:
              filter.status === null ? "All" : LEAD_STATUS_LABELS[filter.status],
            count:
              filter.status === null
                ? leads.length
                : leads.filter((lead) => lead.status === filter.status).length,
            href: buildFilterHref({ orgSlug, pipelineId, status: filter.status }),
            isActive: filter.status === selected,
            icon: filter.icon,
          }))}
        />
      </ListBoxHeader>

      {selected !== null && visible.length === 0 ? (
        <EmptyState
          icon={Tray}
          title={`No ${LEAD_STATUS_LABELS[selected].toLowerCase()} leads in this pipeline.`}
          description="Choose All to see everyone this pipeline has closed."
          placement={EmptyStatePlacement.InBox}
        />
      ) : (
        <ListBoxRows>
          {visible.map((lead) => (
            <ClosedLeadRow
              key={lead.leadId}
              organizationId={organizationId}
              orgSlug={orgSlug}
              lead={lead}
            />
          ))}
        </ListBoxRows>
      )}
    </ListBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The pipeline crumb reads "Pipeline" rather than the name: loadClosedLeads
// returns only the leads, and this page makes no second read to fetch it.
/** Everyone this pipeline has finished with, filterable by outcome. */
export async function ClosedLeadsPanel({
  orgSlug,
  pipelineId,
  rawStatus,
}: ClosedLeadsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  const leads = await loadClosedLeads({
    organizationId: workspace.organizationId,
    actorUserId: workspace.userId,
    pipelineId,
  }).catch((error: unknown) => {
    if (error instanceof PipelineNotFoundError) notFound();
    throw error;
  });

  // An unrecognised status is dropped rather than refused: a stale link should
  // show the whole list, not an error page.
  const selected =
    LEAD_TERMINAL_STATUSES.find((status) => status === rawStatus) ?? null;
  const boardRoute = buildOrgPipelineRoute({ slug: orgSlug, pipelineId });
  const breadcrumbs: BreadcrumbItem[] = [
    {
      label: "Pipelines",
      href: buildOrgRoute({ slug: orgSlug, section: OrgSection.Pipelines }),
    },
    { label: "Pipeline", href: boardRoute },
    { label: "Closed", href: null },
  ];

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <BreadcrumbTrailSetter items={breadcrumbs} />
      <PageHeader title="Closed leads" />

      {leads.length === 0 ? (
        <EmptyState
          icon={Tray}
          title="No closed leads yet"
          description="Leads land here once they're hired, rejected, or withdraw."
          action={
            <Button asChild variant="outline" className="cursor-pointer">
              <Link href={boardRoute}>View active leads</Link>
            </Button>
          }
          placement={EmptyStatePlacement.Standalone}
        />
      ) : (
        <ClosedLeadListBox
          organizationId={workspace.organizationId}
          orgSlug={orgSlug}
          pipelineId={pipelineId}
          leads={leads}
          selected={selected}
        />
      )}
    </div>
  );
}
