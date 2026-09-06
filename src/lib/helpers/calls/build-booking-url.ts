import { BOOKING_REF_FIELD } from "@/lib/constants/integrations";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildBookingUrlInput = {
  /** The saved Cal.com event-type link, which may already carry a query. */
  callLinkUrl: string;
  token: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Both carriers, always. Cal.com documents metadata round-tripping for embeds
// but not for a plain booking page, and an unrecognised query parameter costs
// nothing: designing for the optimistic case and being wrong is a rewrite.
/** Attach the attribution token to a booking link under both carriers. */
export function buildBookingUrl({
  callLinkUrl,
  token,
}: BuildBookingUrlInput): string {
  const url = new URL(callLinkUrl);
  url.searchParams.set(`metadata[${BOOKING_REF_FIELD}]`, token);
  url.searchParams.set(BOOKING_REF_FIELD, token);

  return url.toString();
}
