"use client";

import { type ComponentProps, Fragment } from "react";
import { useLocalTimeZone } from "@/hooks/use-local-time-zone";
import { SessionEventSource } from "@/lib/enums/workbench";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatPreciseDateTime } from "@/lib/helpers/common/format-precise-date-time";
import { toSessionEventPayloadEntries } from "@/lib/helpers/workbench/to-session-event-payload-entries";
import type { SessionEventView } from "@/lib/types/workbench";
import { Badge } from "@/shadcn-components/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shadcn-components/table";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SessionEventTableProps = {
  events: readonly SessionEventView[];
};

type BadgeVariant = NonNullable<ComponentProps<typeof Badge>["variant"]>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The zone the server has, which is the only one both tiers can agree on
// before hydration.
const SERVER_TIME_ZONE = "UTC";

// Server rows are the only ones a candidate cannot forge, so they stand out.
const SOURCE_BADGE_VARIANTS: Record<SessionEventSource, BadgeVariant> = {
  [SessionEventSource.Server]: "default",
  [SessionEventSource.Daemon]: "secondary",
  [SessionEventSource.Browser]: "outline",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A client component only for the reader's time zone: times render in UTC
// until hydration, then in the zone the reader is actually in.
/** One page of raw session events, newest first, with each payload spelled out. */
export function SessionEventTable({ events }: SessionEventTableProps) {
  const timeZone = useLocalTimeZone() ?? SERVER_TIME_ZONE;

  if (events.length === 0) {
    return <p className="text-muted-foreground text-sm">No events yet</p>;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>#</TableHead>
          <TableHead>Occurred</TableHead>
          <TableHead>Source</TableHead>
          <TableHead>Kind</TableHead>
          <TableHead>Worktree</TableHead>
          <TableHead>Payload</TableHead>
          <TableHead>Lag</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((event) => (
          <TableRow key={event.id}>
            <TableCell className="text-muted-foreground align-top font-mono">
              {event.sequence}
            </TableCell>
            <TableCell className="align-top font-mono text-xs">
              <time dateTime={event.occurredAt.toISOString()}>
                {formatPreciseDateTime({ value: event.occurredAt, timeZone })}
              </time>
            </TableCell>
            <TableCell className="align-top">
              <Badge variant={SOURCE_BADGE_VARIANTS[event.source]}>
                {event.source}
              </Badge>
            </TableCell>
            <TableCell className="align-top font-mono text-xs">
              {event.kind}
            </TableCell>
            <TableCell className="text-muted-foreground align-top text-xs">
              {event.worktreeName ?? "—"}
            </TableCell>
            <TableCell className="min-w-72 align-top whitespace-normal">
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 font-mono text-xs">
                {toSessionEventPayloadEntries(event.payload).map((entry) => (
                  <Fragment key={entry.key}>
                    <dt className="text-muted-foreground">{entry.key}</dt>
                    <dd className="break-all">{entry.value}</dd>
                  </Fragment>
                ))}
              </dl>
            </TableCell>
            {/* How long the event sat in a queue before the edge stored it. */}
            <TableCell className="text-muted-foreground align-top font-mono text-xs">
              {formatDurationMs(
                event.receivedAt.getTime() - event.occurredAt.getTime(),
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
