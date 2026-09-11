// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FormatPreciseDateTimeInput = {
  value: Date;
  /** Always explicit: an implicit zone is the runtime's, which differs by tier. */
  timeZone: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Down to the millisecond and on a 24-hour clock, because events a batch
// carried together are often only milliseconds apart.
/** A timestamp as "Sep 10, 14:03:27.412", in the zone given. */
export function formatPreciseDateTime({
  value,
  timeZone,
}: FormatPreciseDateTimeInput): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    fractionalSecondDigits: 3,
    hourCycle: "h23",
    timeZone,
  }).format(value);
}
