import type { Metadata } from "next";
import { SessionEventsPanel } from "@/app/org/[orgSlug]/assessments/[assessmentId]/events/components/session-events-panel";
import { sessionEventLogSearchParamsSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SessionEventsPageProps = {
  params: Promise<{ orgSlug: string; assessmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Workbench events · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One workbench assessment's raw session events, as the workspace sees them. */
export default async function SessionEventsPage({
  params,
  searchParams,
}: SessionEventsPageProps) {
  const { orgSlug, assessmentId } = await params;
  const { source, kind, page } = sessionEventLogSearchParamsSchema.parse(
    await searchParams,
  );

  return (
    <SessionEventsPanel
      orgSlug={orgSlug}
      assessmentId={assessmentId}
      filter={{ source, kind }}
      page={page}
    />
  );
}
