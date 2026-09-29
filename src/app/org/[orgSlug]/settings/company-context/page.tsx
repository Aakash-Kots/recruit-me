import type { Metadata } from "next";
import { CompanyContextSettingsPanel } from "@/app/org/[orgSlug]/settings/components/company-context-settings-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyContextSettingsPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = {
  title: "Company context · Settings · recruit-me",
};

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The documents that ground the workspace's copilot and briefs, for owners and admins only. */
export default async function CompanyContextSettingsPage({
  params,
}: CompanyContextSettingsPageProps) {
  const { orgSlug } = await params;

  return <CompanyContextSettingsPanel orgSlug={orgSlug} />;
}
