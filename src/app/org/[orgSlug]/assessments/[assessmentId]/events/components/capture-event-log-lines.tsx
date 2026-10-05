"use client";

import { Fragment } from "react";
import { useLocalTimeZone } from "@/hooks/use-local-time-zone";
import { CaptureSource } from "@/lib/enums/capture";
import { TerminalLogKindTone } from "@/lib/enums/terminal-log";
import { formatPreciseDateTime } from "@/lib/helpers/common/format-precise-date-time";
import { toCapturePayloadEntries } from "@/lib/helpers/capture/to-capture-payload-entries";
import type { CaptureEventView } from "@/lib/types/capture";
import { TerminalLogLine } from "@/shared-components/terminal-log-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CaptureEventLogLinesProps = {
  events: readonly CaptureEventView[];
  /** Each stream's short name, by stream id. */
  streamLabels: Record<string, string>;
};

type CaptureEventBlockProps = {
  event: CaptureEventView;
  streamLabel: string;
  timeZone: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The zone the server has, which is the only one both tiers can agree on
// before hydration.
const SERVER_TIME_ZONE = "UTC";

const SOURCE_KIND_TONES: Record<CaptureSource, TerminalLogKindTone> = {
  [CaptureSource.AgentHooks]: TerminalLogKindTone.Blue,
  [CaptureSource.WorkingTreeSnapshot]: TerminalLogKindTone.Magenta,
  [CaptureSource.AgentTranscript]: TerminalLogKindTone.Blue,
  [CaptureSource.EditorExtension]: TerminalLogKindTone.Magenta,
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CaptureEventBlock({
  event,
  streamLabel,
  timeZone,
}: CaptureEventBlockProps) {
  const payloadEntries = toCapturePayloadEntries(event.payload);

  return (
    <>
      <TerminalLogLine
        timestamp={
          <time dateTime={event.occurredAt.toISOString()}>
            {formatPreciseDateTime({ value: event.occurredAt, timeZone })}
          </time>
        }
        kind={event.source}
        kindTone={SOURCE_KIND_TONES[event.source]}
      >
        {event.kind}
        <span className="text-muted-foreground">
          {"  "}
          {streamLabel}
          {/* Large texts sit in capture_body; the log names them and shows only what was inlined. */}
          {event.bodyFields.map((field) => `  +${field}`).join("")}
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
/** One page of raw capture events as terminal log lines, each payload spelled out beneath its event. */
export function CaptureEventLogLines({
  events,
  streamLabels,
}: CaptureEventLogLinesProps) {
  const timeZone = useLocalTimeZone() ?? SERVER_TIME_ZONE;

  if (events.length === 0) {
    return <li className="text-muted-foreground">No events yet</li>;
  }

  return events.map((event) => (
    <CaptureEventBlock
      key={event.id}
      event={event}
      streamLabel={streamLabels[event.streamId] ?? "—"}
      timeZone={timeZone}
    />
  ));
}
