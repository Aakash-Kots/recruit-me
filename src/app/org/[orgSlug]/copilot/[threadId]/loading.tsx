import { CopilotPanelSkeleton } from "@/app/org/[orgSlug]/copilot/components/copilot-panel-skeleton";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the copilot canvas while a saved thread loads. */
export default function CopilotThreadLoading() {
  return <CopilotPanelSkeleton />;
}
