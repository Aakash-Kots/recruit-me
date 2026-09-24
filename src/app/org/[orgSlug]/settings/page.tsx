import type { Metadata } from "next";
import { GeneralSettingsPanel } from "@/app/org/[orgSlug]/settings/components/general-settings-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SettingsPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Settings · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** General workspace settings, for owners and admins only. */
export default async function SettingsPage({ params }: SettingsPageProps) {
  const { orgSlug } = await params;

  return <GeneralSettingsPanel orgSlug={orgSlug} />;
}
