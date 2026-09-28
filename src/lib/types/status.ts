import type { StatusTone } from "@/lib/enums/status";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** The tones an alert banner may take; purple marks a finished record, never a notice. */
export type AlertBannerTone = Exclude<StatusTone, StatusTone.Purple>;
