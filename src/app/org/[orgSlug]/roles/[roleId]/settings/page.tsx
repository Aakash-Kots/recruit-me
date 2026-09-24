import type { Metadata } from "next";
import { RoleSettingsPanel } from "@/app/org/[orgSlug]/roles/[roleId]/settings/components/role-settings-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleSettingsPageProps = {
  params: Promise<{ orgSlug: string; roleId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Role settings · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The role's own details and the stages it runs people through. */
export default async function RoleSettingsPage({
  params,
}: RoleSettingsPageProps) {
  const { orgSlug, roleId } = await params;

  return <RoleSettingsPanel orgSlug={orgSlug} roleId={roleId} />;
}
