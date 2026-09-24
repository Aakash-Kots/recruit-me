import type { Metadata } from "next";
import { BriefsPanel } from "@/app/org/[orgSlug]/assessments/components/briefs-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefsPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Briefs · Assessments · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Every assessment brief the workspace has written. */
export default async function BriefsPage({ params }: BriefsPageProps) {
  const { orgSlug } = await params;

  return <BriefsPanel orgSlug={orgSlug} />;
}
