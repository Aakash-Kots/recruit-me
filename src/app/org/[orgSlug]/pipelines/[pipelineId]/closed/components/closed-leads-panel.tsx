import { ArrowLeft } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReopenLeadButton } from "@/app/org/[orgSlug]/pipelines/[pipelineId]/closed/components/reopen-lead-button";
import {
  LEAD_STATUS_LABELS,
  LEAD_TERMINAL_STATUSES,
} from "@/lib/constants/leads";
import { LeadStatus } from "@/lib/enums/leads";
import { PipelineView } from "@/lib/enums/pipelines";
import { PipelineNotFoundError } from "@/lib/errors/pipelines";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import {
  buildOrgLeadRoute,
  buildOrgPipelineRoute,
} from "@/lib/helpers/routes/build-org-route";
import type { ClosedLead } from "@/lib/types/leads";
import { Badge } from "@/shadcn-components/badge";
import { Card, CardContent } from "@/shadcn-components/card";
import { requireWorkspace } from "@/server/organizations";
import { loadClosedLeads } from "@/server/services/leads/load-closed-leads";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClosedLeadsPanelProps = {
  orgSlug: string;
  pipelineId: string;
  /** Straight off the URL, so it is narrowed here rather than trusted. */
  rawStatus: string | undefined;
};

type StatusFilterLinksProps = {
  orgSlug: string;
  pipelineId: string;
  selected: LeadStatus | null;
};

type ClosedLeadRowProps = {
  organizationId: string;
  orgSlug: string;
  lead: ClosedLead;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The path of this list filtered to one outcome, or to all of them. */
function buildFilterHref(
  orgSlug: string,
  pipelineId: string,
  status: LeadStatus | null,
): string {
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

function StatusFilterLinks({
  orgSlug,
  pipelineId,
  selected,
}: StatusFilterLinksProps) {
  const options: (LeadStatus | null)[] = [null, ...LEAD_TERMINAL_STATUSES];

  return (
    <div className="flex flex-wrap gap-2">
      {options.map((option) => (
        <Link
          key={option ?? "all"}
          href={buildFilterHref(orgSlug, pipelineId, option)}
          className="cursor-pointer"
        >
          <Badge variant={option === selected ? "default" : "outline"}>
            {option === null ? "All" : LEAD_STATUS_LABELS[option]}
          </Badge>
        </Link>
      ))}
    </div>
  );
}

function ClosedLeadRow({
  organizationId,
  orgSlug,
  lead,
}: ClosedLeadRowProps) {
  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col">
        <Link
          href={buildOrgLeadRoute({ slug: orgSlug, leadId: lead.leadId })}
          className="hover:text-primary cursor-pointer truncate text-sm font-medium transition-colors"
        >
          {lead.candidate.name}
        </Link>
        <span className="text-muted-foreground truncate font-mono text-xs">
          was in {lead.stageName ?? "a removed stage"} ·{" "}
          {formatCalendarDate(lead.closedAt)}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <Badge variant="secondary">{LEAD_STATUS_LABELS[lead.status]}</Badge>
        <ReopenLeadButton
          organizationId={organizationId}
          leadId={lead.leadId}
        />
      </div>
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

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
  const visible =
    selected === null
      ? leads
      : leads.filter((lead) => lead.status === selected);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          href={buildOrgPipelineRoute({ slug: orgSlug, pipelineId })}
          className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer items-center gap-1.5 text-sm transition-colors"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          Back to board
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">Closed leads</h1>
        <StatusFilterLinks
          orgSlug={orgSlug}
          pipelineId={pipelineId}
          selected={selected}
        />
      </div>

      <Card>
        <CardContent>
          {visible.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">
              Nobody has been closed out of this pipeline yet.
            </p>
          ) : (
            <ul className="divide-y">
              {visible.map((lead) => (
                <ClosedLeadRow
                  key={lead.leadId}
                  organizationId={workspace.organizationId}
                  orgSlug={orgSlug}
                  lead={lead}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
