import type { CalBookingPayload } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveBookingMeetingUrlInput = {
  booking: CalBookingPayload;
  /** The invite's own booking URL, which is always a real link. */
  fallbackUrl: string;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Whether a Cal.com location string is a link rather than a phone or address. */
function toHttpsUrl(value: string | null | undefined): string | null {
  if (!value) return null;

  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

// call.meetingUrl is not null, and a phone or in-person booking carries no URL
// at all, so the invite's link is the floor rather than an empty string.
/** Pick the best real meeting URL a booking offers, never returning null. */
export function resolveBookingMeetingUrl({
  booking,
  fallbackUrl,
}: ResolveBookingMeetingUrlInput): string {
  return (
    toHttpsUrl(booking.videoCallData?.url) ??
    toHttpsUrl(booking.location) ??
    fallbackUrl
  );
}
