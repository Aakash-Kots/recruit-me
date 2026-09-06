import { createHash } from "node:crypto";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildCalDeliveryIdInput = {
  endpointToken: string;
  /** Exactly as it arrived, so a retry of the same delivery hashes the same. */
  rawBody: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Cal.com sends no delivery id, so one is derived. The endpoint token is hashed
// in because one Cal.com account can serve two workspaces: the same bytes reach
// both, and without the token the second would dedupe against the first and be
// lost. Two genuinely distinct events with identical bodies still collapse.
/** Derive the idempotency key for one Cal.com delivery to one workspace. */
export function buildCalDeliveryId({
  endpointToken,
  rawBody,
}: BuildCalDeliveryIdInput): string {
  return createHash("sha256")
    .update(`${endpointToken}\n${rawBody}`, "utf8")
    .digest("hex");
}
