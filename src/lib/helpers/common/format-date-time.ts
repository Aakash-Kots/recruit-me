// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FormatDateTimeInput = {
  value: Date;
  /** Always explicit: an implicit zone is the runtime's, which differs by tier. */
  timeZone: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Deliberately not cached at module scope the way format-calendar-date.ts is:
// the zone varies per caller, and a page renders a handful of calls.
/** A timestamp as "Tue, Sep 8, 2:00 PM PDT", in the zone given. */
export function formatDateTime({ value, timeZone }: FormatDateTimeInput): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  }).format(value);
}
