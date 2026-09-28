import type { Metadata } from "next";
import { OAuthConsentPanel } from "@/app/oauth/consent/components/oauth-consent-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OAuthConsentPageProps = {
  searchParams: Promise<{
    client_id?: string;
    redirect_uri?: string;
    scope?: string;
  }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Approve connection · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Where the OAuth provider asks a visitor to approve an MCP host's access to their workspace. */
export default async function OAuthConsentPage({
  searchParams,
}: OAuthConsentPageProps) {
  const {
    client_id: clientId,
    redirect_uri: redirectUri,
    scope,
  } = await searchParams;

  return (
    <OAuthConsentPanel
      clientId={clientId}
      redirectUri={redirectUri}
      requestedScope={scope}
    />
  );
}
