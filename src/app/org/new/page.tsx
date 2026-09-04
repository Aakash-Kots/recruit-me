import type { Metadata } from "next";
import { CreateWorkspacePanel } from "@/app/org/new/components/create-workspace-panel";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "New workspace · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Where a business starts: naming its first workspace. */
export default function NewWorkspacePage() {
  return <CreateWorkspacePanel />;
}
