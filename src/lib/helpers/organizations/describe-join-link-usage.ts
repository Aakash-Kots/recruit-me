import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { JoinLinkSummary } from "@/lib/types/organizations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** A join link's use count, creation date, and expiry as one meta line. */
export function describeJoinLinkUsage(joinLink: JoinLinkSummary): string {
  const parts = [
    `Used ${pluralize(joinLink.useCount, "time")}`,
    `created ${formatCalendarDate(joinLink.createdAt)}`,
    ...(joinLink.expiresAt === null
      ? []
      : [`expires ${formatCalendarDate(joinLink.expiresAt)}`]),
  ];
  return parts.join(" · ");
}
