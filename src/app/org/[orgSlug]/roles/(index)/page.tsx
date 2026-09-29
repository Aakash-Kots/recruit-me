import type { Metadata } from "next";
import { RolesPanel } from "@/app/org/[orgSlug]/roles/components/roles-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RolesPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Roles · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Every hiring process the workspace is running. */
export default async function RolesPage({ params }: RolesPageProps) {
  const { orgSlug } = await params;

  return <RolesPanel orgSlug={orgSlug} />;
}
