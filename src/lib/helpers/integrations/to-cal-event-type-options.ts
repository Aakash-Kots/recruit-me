import type { CalEventTypeGroup } from "@/lib/schemas";
import type { CalEventTypeOption } from "@/lib/types/integrations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The URL is assembled here rather than read off the response because Cal.com
// does not return one: bookerUrl and the profile slug are on the group, the
// event slug on the type, and only the three together address a booking page.
/** Flatten Cal.com's grouped event types into the links the picker offers. */
export function toCalEventTypeOptions(
  groups: readonly CalEventTypeGroup[],
): CalEventTypeOption[] {
  return groups.flatMap((group) => {
    const profileSlug = group.profile.slug;
    if (!profileSlug) return [];

    // A hidden event type has no reachable booking page, so offering it would
    // hand the operator a link that 404s for the candidate.
    return group.eventTypes
      .filter((eventType) => eventType.hidden !== true)
      .map((eventType) => ({
        title: eventType.title,
        bookingUrl: `${group.bookerUrl}/${profileSlug}/${eventType.slug}`,
        durationMinutes: eventType.length ?? null,
      }));
  });
}
