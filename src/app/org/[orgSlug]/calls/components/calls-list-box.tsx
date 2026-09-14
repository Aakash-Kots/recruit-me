"use client";

import { useState } from "react";
import {
  ArrowSquareOut,
  CheckCircle,
  Circle,
  VideoCamera,
} from "@phosphor-icons/react";
import Link from "next/link";
import {
  CALL_AWAITING_OUTCOME_LABEL,
  CALL_KIND_LABELS,
  CALL_STATUS_LABELS,
  CALL_STATUS_TONES,
} from "@/lib/constants/calls";
import { CallStatus } from "@/lib/enums/calls";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant, ListBoxTabKind } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import { isCallAwaitingOutcome } from "@/lib/helpers/calls/is-call-awaiting-outcome";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildOrgLeadRoute } from "@/lib/helpers/routes/build-org-route";
import type { CallView, WorkspaceCallRow } from "@/lib/types/calls";
import { Button } from "@/shadcn-components/button";
import { EmptyState } from "@/shared-components/empty-state";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
  ListBoxTabs,
} from "@/shared-components/list-box";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** Which half of the workspace's calls the list box is showing. */
enum CallsListView {
  Open = "open",
  ClosedOut = "closed-out",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CallsListBoxProps = {
  orgSlug: string;
  openRows: WorkspaceCallRow[];
  closedRows: WorkspaceCallRow[];
  now: Date;
};

type CallListRowProps = {
  orgSlug: string;
  row: WorkspaceCallRow;
  now: Date;
};

type CallStatusLabelProps = {
  call: CallView;
  now: Date;
};

type CallMetaLineProps = {
  row: WorkspaceCallRow;
};

type CallsListRowsProps = {
  orgSlug: string;
  rows: WorkspaceCallRow[];
  view: CallsListView;
  now: Date;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CallStatusLabel({ call, now }: CallStatusLabelProps) {
  if (isCallAwaitingOutcome({ call, now })) {
    return <StatusLabel tone={StatusTone.Amber} label={CALL_AWAITING_OUTCOME_LABEL} />;
  }

  return (
    <StatusLabel
      tone={CALL_STATUS_TONES[call.status]}
      label={CALL_STATUS_LABELS[call.status]}
    />
  );
}

function CallMetaLine({ row }: CallMetaLineProps) {
  const { call } = row;

  return (
    <p className="text-muted-foreground font-mono text-xs">
      {row.pipelineName} · <LocalDateTime value={call.scheduledAt} /> ·{" "}
      {pluralize(call.durationMinutes, "minute")}
      {call.participants.length === 0
        ? null
        : ` · ${call.participants.map((participant) => participant.name).join(", ")}`}
      {call.scheduledByName === null ? null : ` · scheduled by ${call.scheduledByName}`}
    </p>
  );
}

function CallListRow({ orgSlug, row, now }: CallListRowProps) {
  const { call } = row;
  const isScheduled = call.status === CallStatus.Scheduled;

  return (
    <ListBoxRow isInteractive>
      <VideoCamera aria-hidden className="text-muted-foreground size-4 shrink-0 self-start mt-0.5" />
      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <Link
            href={buildOrgLeadRoute({ slug: orgSlug, leadId: call.leadId })}
            className="hover:text-primary focus-visible:ring-ring/50 w-fit cursor-pointer rounded-sm text-sm font-medium outline-none transition-colors focus-visible:ring-[3px]"
          >
            {CALL_KIND_LABELS[call.kind]} with {row.candidateName}
          </Link>
          <CallMetaLine row={row} />
          {isScheduled || call.summary === null ? null : (
            <p className="text-muted-foreground line-clamp-2 text-sm">{call.summary}</p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-3">
          {isScheduled ? (
            <Button asChild variant="outline" size="sm" className="cursor-pointer">
              <a href={call.meetingUrl} target="_blank" rel="noreferrer">
                <ArrowSquareOut aria-hidden />
                Join
              </a>
            </Button>
          ) : null}
          <CallStatusLabel call={call} now={now} />
        </div>
      </div>
    </ListBoxRow>
  );
}

function CallsListRows({ orgSlug, rows, view, now }: CallsListRowsProps) {
  if (rows.length === 0) {
    return view === CallsListView.Open ? (
      <EmptyState
        icon={VideoCamera}
        title="No open calls"
        description="No calls are booked. Schedule one from a lead."
        placement={EmptyStatePlacement.InBox}
      />
    ) : (
      <EmptyState
        icon={VideoCamera}
        title="No closed calls"
        description="Nothing has been closed out yet."
        placement={EmptyStatePlacement.InBox}
      />
    );
  }

  return (
    <ListBoxRows>
      {rows.map((row) => (
        <CallListRow key={row.call.callId} orgSlug={orgSlug} row={row} now={now} />
      ))}
    </ListBoxRows>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The workspace's calls in one list box, toggled between open and closed out. */
export function CallsListBox({ orgSlug, openRows, closedRows, now }: CallsListBoxProps) {
  const [view, setView] = useState<CallsListView>(CallsListView.Open);

  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <ListBoxTabs
          items={[
            {
              kind: ListBoxTabKind.Button,
              label: "Open",
              count: openRows.length,
              onSelect: () => setView(CallsListView.Open),
              isActive: view === CallsListView.Open,
              icon: Circle,
            },
            {
              kind: ListBoxTabKind.Button,
              label: "Closed out",
              count: closedRows.length,
              onSelect: () => setView(CallsListView.ClosedOut),
              isActive: view === CallsListView.ClosedOut,
              icon: CheckCircle,
            },
          ]}
        />
      </ListBoxHeader>
      <CallsListRows
        orgSlug={orgSlug}
        rows={view === CallsListView.Open ? openRows : closedRows}
        view={view}
        now={now}
      />
    </ListBox>
  );
}
