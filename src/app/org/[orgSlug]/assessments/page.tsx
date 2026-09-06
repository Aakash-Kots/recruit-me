import type { Metadata } from "next";
import { AssessmentsPanel } from "@/app/org/[orgSlug]/assessments/components/assessments-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentsPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Assessments · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Every assessment the workspace has issued. */
export default async function AssessmentsPage({
  params,
}: AssessmentsPageProps) {
  const { orgSlug } = await params;

  return <AssessmentsPanel orgSlug={orgSlug} />;
}
