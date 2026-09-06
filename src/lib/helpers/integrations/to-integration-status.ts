import { IntegrationStatus } from "@/lib/enums/integrations";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Defaults to the state that grants nothing, so a value this build does not
// recognise reads as not-yet-working rather than as connected.
/** Read a stored integration status back as the enum. */
export function toIntegrationStatus(value: string): IntegrationStatus {
  return (
    Object.values(IntegrationStatus).find((entry) => entry === value) ??
    IntegrationStatus.PendingVerification
  );
}
