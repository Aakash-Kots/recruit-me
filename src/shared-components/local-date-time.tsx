"use client";

import { useLocalTimeZone } from "@/hooks/use-local-time-zone";
import { formatDateTime } from "@/lib/helpers/common/format-date-time";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type LocalDateTimeProps = {
  value: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The zone the server has, which is the only one both tiers can agree on
// before hydration.
const SERVER_TIME_ZONE = "UTC";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rendered in UTC first so the server HTML and the first client paint match
// exactly, then re-rendered once the browser's own zone is readable.
/** An instant, labelled with the zone it is being shown in. */
export function LocalDateTime({ value }: LocalDateTimeProps) {
  const timeZone = useLocalTimeZone();

  return (
    <time dateTime={value.toISOString()}>
      {formatDateTime({ value, timeZone: timeZone ?? SERVER_TIME_ZONE })}
    </time>
  );
}
