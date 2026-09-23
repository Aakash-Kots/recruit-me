import type { Metadata } from "next";
import { BriefEditorPanel } from "@/app/org/[orgSlug]/assessments/briefs/[briefId]/components/brief-editor-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefPageProps = {
  params: Promise<{ orgSlug: string; briefId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Brief · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One brief: its prose, its rubric, and what a candidate would read. */
export default async function BriefPage({ params }: BriefPageProps) {
  const { orgSlug, briefId } = await params;

  return <BriefEditorPanel orgSlug={orgSlug} briefId={briefId} />;
}
