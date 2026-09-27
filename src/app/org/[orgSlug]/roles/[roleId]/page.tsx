import type { Metadata } from "next";
import { RolePanel } from "@/app/org/[orgSlug]/roles/[roleId]/components/role-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SearchParamValue = string | string[] | undefined;

type RolePageProps = {
  params: Promise<{ orgSlug: string; roleId: string }>;
  searchParams: Promise<{
    status?: SearchParamValue;
    lang?: SearchParamValue;
    q?: SearchParamValue;
    sort?: SearchParamValue;
    brief?: SearchParamValue;
  }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Role · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One role's candidates, filtered by decision. */
export default async function RolePage({
  params,
  searchParams,
}: RolePageProps) {
  const [{ orgSlug, roleId }, { status, lang, q, sort, brief }] =
    await Promise.all([params, searchParams]);

  return (
    <RolePanel
      orgSlug={orgSlug}
      roleId={roleId}
      rawSearchParams={{
        status: Array.isArray(status) ? status[0] : status,
        lang: Array.isArray(lang) ? lang[0] : lang,
        query: Array.isArray(q) ? q[0] : q,
        sort: Array.isArray(sort) ? sort[0] : sort,
        brief: Array.isArray(brief) ? brief[0] : brief,
      }}
    />
  );
}
