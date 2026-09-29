import type { Metadata } from "next";
import { CompanyContextOnboardingPanel } from "@/app/org/onboarding/[orgSlug]/company-context/components/company-context-onboarding-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyContextOnboardingPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = {
  title: "Company context · Set up · recruit-me",
};

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The optional set-up step where a new workspace uploads its first company documents. */
export default async function CompanyContextOnboardingPage({
  params,
}: CompanyContextOnboardingPageProps) {
  const { orgSlug } = await params;

  return <CompanyContextOnboardingPanel orgSlug={orgSlug} />;
}
