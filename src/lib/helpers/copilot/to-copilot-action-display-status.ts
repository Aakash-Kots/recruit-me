import {
  CopilotActionDisplayStatus,
  CopilotActionStatus,
} from "@/lib/enums/copilot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ToCopilotActionDisplayStatusInput = {
  status: CopilotActionStatus;
  expiresAt: Date;
  now: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DISPLAY_STATUS_BY_STORED: Record<
  CopilotActionStatus,
  CopilotActionDisplayStatus
> = {
  [CopilotActionStatus.Pending]: CopilotActionDisplayStatus.Pending,
  [CopilotActionStatus.Confirmed]: CopilotActionDisplayStatus.Confirmed,
  [CopilotActionStatus.Dismissed]: CopilotActionDisplayStatus.Dismissed,
  [CopilotActionStatus.Failed]: CopilotActionDisplayStatus.Failed,
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Expired is never stored: a pending row past its deadline reads as expired to
// the card, the replay and the claim alike, so no sweeper is needed.
/** What an action card shows for a stored status at a given moment. */
export function toCopilotActionDisplayStatus({
  status,
  expiresAt,
  now,
}: ToCopilotActionDisplayStatusInput): CopilotActionDisplayStatus {
  if (
    status === CopilotActionStatus.Pending &&
    expiresAt.getTime() <= now.getTime()
  ) {
    return CopilotActionDisplayStatus.Expired;
  }
  return DISPLAY_STATUS_BY_STORED[status];
}
