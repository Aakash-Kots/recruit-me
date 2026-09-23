import type { Metadata } from "next";
import { MembersPanel } from "@/app/org/[orgSlug]/settings/components/members-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type MembersPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Members · Settings · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Who is in the workspace and how to bring in more people. */
export default async function MembersPage({ params }: MembersPageProps) {
  const { orgSlug } = await params;

  return <MembersPanel orgSlug={orgSlug} />;
}
