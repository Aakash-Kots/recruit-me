import type { Metadata } from "next";
import { RolePanel } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchParamValue = string | string[] | undefined;

type RolePageProps = {
  params: Promise<{ orgSlug: string; roleId: string }>;
  searchParams: Promise<{
    lang?: SearchParamValue;
    q?: SearchParamValue;
    assessment?: SearchParamValue;
  }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Role · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One role's assessments, and the candidates of whichever one is picked. */
export default async function RolePage({
  params,
  searchParams,
}: RolePageProps) {
  const [{ orgSlug, roleId }, { lang, q, assessment }] =
    await Promise.all([params, searchParams]);

  return (
    <RolePanel
      orgSlug={orgSlug}
      roleId={roleId}
      rawSearchParams={{
        lang: Array.isArray(lang) ? lang[0] : lang,
        query: Array.isArray(q) ? q[0] : q,
        assessment: Array.isArray(assessment) ? assessment[0] : assessment,
      }}
    />
  );
}
