import type { Metadata } from "next";
import { ClosedLeadsPanel } from "@/app/org/[orgSlug]/roles/[roleId]/closed/components/closed-leads-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClosedLeadsPageProps = {
  params: Promise<{ orgSlug: string; roleId: string }>;
  searchParams: Promise<{ status?: string | string[] }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Closed leads · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The people whose run through this role has ended. */
export default async function ClosedLeadsPage({
  params,
  searchParams,
}: ClosedLeadsPageProps) {
  const [{ orgSlug, roleId }, { status }] = await Promise.all([
    params,
    searchParams,
  ]);

  return (
    <ClosedLeadsPanel
      orgSlug={orgSlug}
      roleId={roleId}
      rawStatus={Array.isArray(status) ? status[0] : status}
    />
  );
}
