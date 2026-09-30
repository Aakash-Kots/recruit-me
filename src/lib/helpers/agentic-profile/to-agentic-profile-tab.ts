import { AgenticProfileTab } from "@/lib/enums/agentic-profile";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// A missing, repeated or stale `?tab=` lands on Projects, the tab with work to do.
/** Read the page's `tab` search param as a tab, defaulting to Projects. */
export function toAgenticProfileTab(
  value: string | string[] | undefined,
): AgenticProfileTab {
  return (
    Object.values(AgenticProfileTab).find((entry) => entry === value) ??
    AgenticProfileTab.Projects
  );
}
