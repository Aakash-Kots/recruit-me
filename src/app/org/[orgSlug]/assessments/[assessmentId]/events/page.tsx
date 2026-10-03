import type { Metadata } from "next";
import { CaptureEventsPanel } from "@/app/org/[orgSlug]/assessments/[assessmentId]/events/components/capture-events-panel";
import { CaptureEventPageDirection } from "@/lib/enums/capture";
import { captureEventLogSearchParamsSchema } from "@/lib/schemas";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CaptureEventsPageProps = {
  params: Promise<{ orgSlug: string; assessmentId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Capture events · Telos" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One assessment's raw capture events, as the workspace sees them. */
export default async function CaptureEventsPage({
  params,
  searchParams,
}: CaptureEventsPageProps) {
  const { orgSlug, assessmentId } = await params;
  const { stream, kind, before, after } =
    captureEventLogSearchParamsSchema.parse(await searchParams);

  // Only a hand-edited URL carries both cursors; stepping older wins.
  const page = before
    ? { direction: CaptureEventPageDirection.Older, cursor: before }
    : after
      ? { direction: CaptureEventPageDirection.Newer, cursor: after }
      : null;

  return (
    <CaptureEventsPanel
      orgSlug={orgSlug}
      assessmentId={assessmentId}
      filter={{ streamId: stream, kind }}
      page={page}
    />
  );
}
