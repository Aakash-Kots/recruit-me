import type { StatusTone } from "@/lib/enums/status";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// A headline state is never "waiting on you": that belongs on a label, where
// it can sit beside the state rather than replace it.
/** The tones a solid state pill may take; amber is excluded. */
export type StatePillTone = Exclude<StatusTone, StatusTone.Amber>;

/** The tones an alert banner may take; purple marks a finished record, never a notice. */
export type AlertBannerTone = Exclude<StatusTone, StatusTone.Purple>;
