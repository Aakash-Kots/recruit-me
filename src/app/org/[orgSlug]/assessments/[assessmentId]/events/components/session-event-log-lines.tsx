"use client";

import { Fragment } from "react";
import { useLocalTimeZone } from "@/hooks/use-local-time-zone";
import { SessionEventSource } from "@/lib/enums/workbench";
import { TerminalLogKindTone } from "@/lib/enums/terminal-log";
import { formatDurationMs } from "@/lib/helpers/common/format-duration-ms";
import { formatPreciseDateTime } from "@/lib/helpers/common/format-precise-date-time";
import { toSessionEventPayloadEntries } from "@/lib/helpers/workbench/to-session-event-payload-entries";
import type { SessionEventView } from "@/lib/types/workbench";
import { TerminalLogLine } from "@/shared-components/terminal-log-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SessionEventLogLinesProps = {
  events: readonly SessionEventView[];
};

type SessionEventBlockProps = {
  event: SessionEventView;
  timeZone: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The zone the server has, which is the only one both tiers can agree on
// before hydration.
const SERVER_TIME_ZONE = "UTC";

// Server lines are the only ones a candidate cannot forge, so they stand out.
const SOURCE_KIND_TONES: Record<SessionEventSource, TerminalLogKindTone> = {
  [SessionEventSource.Server]: TerminalLogKindTone.Green,
  [SessionEventSource.Daemon]: TerminalLogKindTone.Blue,
  [SessionEventSource.Browser]: TerminalLogKindTone.Muted,
  [SessionEventSource.Harness]: TerminalLogKindTone.Blue,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SessionEventBlock({ event, timeZone }: SessionEventBlockProps) {
  const payloadEntries = toSessionEventPayloadEntries(event.payload);

  return (
    <>
      <TerminalLogLine
        timestamp={
          <>
            #{event.sequence}{"  "}
            <time dateTime={event.occurredAt.toISOString()}>
              {formatPreciseDateTime({ value: event.occurredAt, timeZone })}
            </time>
          </>
        }
        kind={event.source}
        kindTone={SOURCE_KIND_TONES[event.source]}
      >
        {event.kind}
        <span className="text-muted-foreground">
          {"  "}
          {event.worktreeName ?? "—"}
          {/* How long the event sat in a queue before the edge stored it. */}
          {"  "}lag{" "}
          {formatDurationMs(
            event.receivedAt.getTime() - event.occurredAt.getTime(),
          )}
        </span>
      </TerminalLogLine>
      {payloadEntries.length === 0 ? null : (
        <li className="w-0 min-w-full pb-2 pl-6 leading-5">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
            {payloadEntries.map((entry) => (
              <Fragment key={entry.key}>
                <dt className="text-muted-foreground">{entry.key}</dt>
                <dd className="break-all whitespace-pre-wrap">{entry.value}</dd>
              </Fragment>
            ))}
          </dl>
        </li>
      )}
    </>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A client component only for the reader's time zone: times render in UTC
// until hydration, then in the zone the reader is actually in.
/** One page of raw session events as terminal log lines, each payload spelled out beneath its event. */
export function SessionEventLogLines({ events }: SessionEventLogLinesProps) {
  const timeZone = useLocalTimeZone() ?? SERVER_TIME_ZONE;

  if (events.length === 0) {
    return <li className="text-muted-foreground">No events yet</li>;
  }

  return events.map((event) => (
    <SessionEventBlock key={event.id} event={event} timeZone={timeZone} />
  ));
}
