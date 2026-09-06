import { CallStatus } from "@/lib/enums/calls";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Read a stored call status back as the enum, defaulting to scheduled. */
export function toCallStatus(value: string): CallStatus {
  return (
    Object.values(CallStatus).find((entry) => entry === value) ??
    CallStatus.Scheduled
  );
}
