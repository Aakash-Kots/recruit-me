import { BOOKING_INVITE_TOKEN_PREFIX } from "@/lib/constants/integrations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Minted in application code rather than as a column default because the
// booking URL is built from the token, so both have to exist before the insert.
/** Mint an unguessable, recognisably-ours attribution token. */
export function mintBookingToken(): string {
  return `${BOOKING_INVITE_TOKEN_PREFIX}${crypto.randomUUID().replaceAll("-", "")}`;
}
