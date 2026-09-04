import type { Metadata } from "next";
import { SettingsPanel } from "@/app/org/[orgSlug]/components/settings-panel";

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

/** Workspace settings, for owners and admins only. */
export default async function SettingsPage({ params }: SettingsPageProps) {
  const { orgSlug } = await params;

  return <SettingsPanel orgSlug={orgSlug} />;
}
