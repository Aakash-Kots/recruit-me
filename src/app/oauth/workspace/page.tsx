import type { Metadata } from "next";
import { OAuthWorkspacePanel } from "@/app/oauth/workspace/components/oauth-workspace-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OAuthWorkspacePageProps = {
  searchParams: Promise<{ client_id?: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Choose a workspace · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Where the OAuth provider sends a signed-in visitor to pick the workspace a connection reads. */
export default async function OAuthWorkspacePage({
  searchParams,
}: OAuthWorkspacePageProps) {
  const { client_id: clientId } = await searchParams;

  return <OAuthWorkspacePanel clientId={clientId} />;
}
