import { WorkbenchShell } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/workbench-shell";
import type { InitialAgentTranscript } from "@/lib/types/workbench";
import { requireUser } from "@/server/auth";
import { findAgentCredentialView } from "@/server/services/workbench/find-agent-credential";
import { resolveCandidateProfileForSandbox } from "@/server/services/workbench/helpers";
import { listAgentSessions } from "@/server/services/workbench/list-agent-sessions";
import { loadAgentTranscript } from "@/server/services/workbench/load-agent-transcript";
import { loadWorkbench } from "@/server/services/workbench/load-workbench";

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
  const user = await requireUser();
  const candidateProfileId = await resolveCandidateProfileForSandbox({
    assessmentId,
  });
  const [credential, agentSessions, workbench] = await Promise.all([
    findAgentCredentialView({ candidateProfileId }),
    listAgentSessions({ assessmentId }),
    loadWorkbench({ userId: user.id, assessmentId }),
  ]);

  // The newest session is the one hydration leaves active, so it is the one
  // whose transcript is on screen before the socket has said anything.
  const newestSession = agentSessions.at(-1);
  const initialTranscript: InitialAgentTranscript | null =
    newestSession === undefined
      ? null
      : {
          agentSessionId: newestSession.id,
          page: await loadAgentTranscript({
            userId: user.id,
            agentSessionId: newestSession.id,
            beforeOrdinal: null,
          }),
        };

  return (
    <WorkbenchShell
      assessmentId={assessmentId}
      repository={workbench.repository}
      initialCredential={credential}
      initialAgentSessions={agentSessions}
      initialTranscript={initialTranscript}
    />
  );
}
