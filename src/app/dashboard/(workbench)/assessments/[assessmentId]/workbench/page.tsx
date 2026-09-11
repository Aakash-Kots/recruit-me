import { WorkbenchShell } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/workbench-shell";
import { findAgentCredentialView } from "@/server/services/workbench/find-agent-credential";
import { resolveCandidateProfileForSandbox } from "@/server/services/workbench/helpers";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchPageProps = {
  params: Promise<{ assessmentId: string }>;
};

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

// Ownership is already gated by the layout, so resolving the candidate off the
// assessment here is safe; the credential seeds the panel before the socket opens.
/** The panes themselves; the layout has already gated access and drawn the header. */
export default async function WorkbenchPage({ params }: WorkbenchPageProps) {
  const { assessmentId } = await params;
  const candidateProfileId = await resolveCandidateProfileForSandbox({
    assessmentId,
  });
  const credential = await findAgentCredentialView({ candidateProfileId });

  return (
    <WorkbenchShell assessmentId={assessmentId} initialCredential={credential} />
  );
}
