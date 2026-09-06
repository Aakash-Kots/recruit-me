import { ArrowSquareOut } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { UnmatchedBookings } from "@/app/org/[orgSlug]/calls/components/unmatched-bookings";
import { CALL_KIND_LABELS, CALL_STATUS_LABELS } from "@/lib/constants/calls";
import { CallStatus } from "@/lib/enums/calls";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgLeadRoute } from "@/lib/helpers/routes/build-org-route";
import type { WorkspaceCallRow } from "@/lib/types/calls";
import { Badge } from "@/shadcn-components/badge";
import { Card, CardContent } from "@/shadcn-components/card";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { requireWorkspace } from "@/server/organizations";
import { listOrganizationCalls } from "@/server/services/calls/list-organization-calls";
import { listUnmatchedBookings } from "@/server/services/calls/list-unmatched-bookings";
import { listLeadOptions } from "@/server/services/leads/list-lead-options";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CallsPanelProps = {
  orgSlug: string;
};

type CallSectionProps = {
  title: string;
  emptyMessage: string;
  orgSlug: string;
  rows: WorkspaceCallRow[];
};

type CallRowProps = {
  orgSlug: string;
  row: WorkspaceCallRow;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CallRow({ orgSlug, row }: CallRowProps) {
  const isScheduled = row.call.status === CallStatus.Scheduled;

  return (
    <li className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col">
        <Link
          href={buildOrgLeadRoute({ slug: orgSlug, leadId: row.call.leadId })}
          className="hover:text-primary cursor-pointer truncate text-sm font-medium transition-colors"
        >
          {CALL_KIND_LABELS[row.call.kind]} with {row.candidateName}
        </Link>
        <span className="text-muted-foreground truncate font-mono text-xs">
          {row.pipelineName} · <LocalDateTime value={row.call.scheduledAt} /> ·{" "}
          {pluralize(row.call.durationMinutes, "minute")}
        </span>
      </div>

      <div className="flex items-center gap-3">
        {isScheduled ? (
          <a
            href={row.call.meetingUrl}
            target="_blank"
            rel="noreferrer"
            className="text-primary flex cursor-pointer items-center gap-1.5 text-xs hover:underline"
          >
            <ArrowSquareOut aria-hidden className="size-3.5" />
            Join
          </a>
        ) : null}
        <Badge variant={isScheduled ? "secondary" : "outline"}>
          {CALL_STATUS_LABELS[row.call.status]}
        </Badge>
      </div>
    </li>
  );
}

function CallSection({
  title,
  emptyMessage,
  orgSlug,
  rows,
}: CallSectionProps) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-sm font-medium">{title}</h2>
      <Card>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">
              {emptyMessage}
            </p>
          ) : (
            <ul className="divide-y">
              {rows.map((row) => (
                <CallRow key={row.call.callId} orgSlug={orgSlug} row={row} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Split on status rather than on the clock: a call nobody closed out is still
// something to do, however long ago it was meant to happen.
/** Every call the workspace has on the books, open ones first. */
export async function CallsPanel({ orgSlug }: CallsPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  const [rows, unmatchedBookings, leadOptions] = await Promise.all([
    listOrganizationCalls({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
    }),
    listUnmatchedBookings({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
    }),
    listLeadOptions({
      organizationId: workspace.organizationId,
      actorUserId: workspace.userId,
    }),
  ]);
  const open = rows.filter((row) => row.call.status === CallStatus.Scheduled);
  const closed = rows
    .filter((row) => row.call.status !== CallStatus.Scheduled)
    .reverse();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Calls</h1>

      <UnmatchedBookings
        organizationId={workspace.organizationId}
        bookings={unmatchedBookings}
        leadOptions={leadOptions}
      />

      <CallSection
        title="Open"
        emptyMessage="No calls are booked. Schedule one from a lead."
        orgSlug={orgSlug}
        rows={open}
      />
      <CallSection
        title="Closed out"
        emptyMessage="Nothing has been closed out yet."
        orgSlug={orgSlug}
        rows={closed}
      />
    </div>
  );
}
