import { StatusTone } from "@/lib/enums/status";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/** The text colour a headline number takes when its tone is itself the warning. */
export const STATUS_TONE_TEXT_CLASSES: Record<StatusTone, string> = {
  [StatusTone.Green]: "text-status-green",
  [StatusTone.Amber]: "text-status-amber",
  [StatusTone.Purple]: "text-status-purple",
  [StatusTone.Red]: "text-status-red",
  [StatusTone.Gray]: "text-muted-foreground",
};
