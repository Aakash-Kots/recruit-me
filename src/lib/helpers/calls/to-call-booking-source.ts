import { CallBookingSource } from "@/lib/enums/calls";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Nullable on the column because every call predating the Cal.com integration
// was booked by hand, which is exactly what null means here.
/** Read a stored booking source back as the enum, defaulting to manual. */
export function toCallBookingSource(value: string | null): CallBookingSource {
  return (
    Object.values(CallBookingSource).find((entry) => entry === value) ??
    CallBookingSource.Manual
  );
}
