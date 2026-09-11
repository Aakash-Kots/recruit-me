import { WorkbenchShell } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/workbench-shell";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchPageProps = {
  params: Promise<{ assessmentId: string }>;
};

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The panes themselves; the layout has already gated access and drawn the header. */
export default async function WorkbenchPage({ params }: WorkbenchPageProps) {
  const { assessmentId } = await params;
  return <WorkbenchShell assessmentId={assessmentId} />;
}
