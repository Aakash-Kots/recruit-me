import type { Metadata } from "next";
import { CandidatesPanel } from "@/app/org/[orgSlug]/candidates/components/candidates-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchParamValue = string | string[] | undefined;

type CandidatesPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{
    scope?: SearchParamValue;
    role?: SearchParamValue;
    status?: SearchParamValue;
    q?: SearchParamValue;
  }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Candidates · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Everyone the workspace holds a role candidate on, one row per person. */
export default async function CandidatesPage({
  params,
  searchParams,
}: CandidatesPageProps) {
  const [{ orgSlug }, { scope, role, status, q }] = await Promise.all([
    params,
    searchParams,
  ]);

  return (
    <CandidatesPanel
      orgSlug={orgSlug}
      rawSearchParams={{
        scope: Array.isArray(scope) ? scope[0] : scope,
        role: Array.isArray(role) ? role[0] : role,
        status: Array.isArray(status) ? status[0] : status,
        query: Array.isArray(q) ? q[0] : q,
      }}
    />
  );
}
