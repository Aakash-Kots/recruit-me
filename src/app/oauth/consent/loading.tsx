import { OAuthEntrySkeleton } from "@/app/oauth/components/oauth-entry-skeleton";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder for the consent page while the client and workspace load. */
export default function OAuthConsentLoading() {
  return <OAuthEntrySkeleton />;
}
