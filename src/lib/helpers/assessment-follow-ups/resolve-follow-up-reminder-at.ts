import type { ResolveFollowUpReminderAtInput } from "@/lib/types/assessment-follow-ups";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** When a candidate who has not begun their follow-up is reminded: halfway through its window. */
export function resolveFollowUpReminderAt({
  openedAt,
  dueAt,
}: ResolveFollowUpReminderAtInput): Date {
  return new Date((openedAt.getTime() + dueAt.getTime()) / 2);
}
