// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FormatTimeOfDayInput = {
  value: Date;
  /** Always explicit: an implicit zone is the runtime's, which differs by tier. */
  timeZone: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A timestamp as just its wall-clock time, "2:32 PM PDT", in the zone given. */
export function formatTimeOfDay({ value, timeZone }: FormatTimeOfDayInput): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  }).format(value);
}
