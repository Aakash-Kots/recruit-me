import { redirect } from "next/navigation";
import { OrgSection } from "@/lib/enums/organizations";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgOverviewPageProps = {
  params: Promise<{ orgSlug: string }>;
};

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

// Pipelines is the work, so the workspace root forwards to it rather than
// holding a summary page nobody would come back to twice.
/** The workspace's front door, which is its pipelines. */
export default async function OrgOverviewPage({ params }: OrgOverviewPageProps) {
  const { orgSlug } = await params;

  redirect(buildOrgRoute({ slug: orgSlug, section: OrgSection.Pipelines }));
}
