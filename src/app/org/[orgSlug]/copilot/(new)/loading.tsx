import { CopilotPanelSkeleton } from "@/app/org/[orgSlug]/copilot/components/copilot-panel-skeleton";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// In a route group so opening a saved thread, which sits beside it, shows its own skeleton.
/** Placeholder shaped like the copilot canvas while a new chat loads. */
export default function NewCopilotChatLoading() {
  return <CopilotPanelSkeleton />;
}
