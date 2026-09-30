import { AgenticProfileSections } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-profile-sections";
import type { AgenticProfileTab } from "@/lib/enums/agentic-profile";
import { requireUser } from "@/server/auth";
import { listAgenticDevices } from "@/server/services/agentic-profile/list-agentic-devices";
import { listAgenticProjects } from "@/server/services/agentic-profile/list-agentic-projects";
import { ensureCandidateProfile } from "@/server/services/candidate-profile/ensure-candidate-profile";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AgenticProfilePanelProps = {
  initialTab: AgenticProfileTab;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Agentic profile management: consent and connect, devices, captured projects, and deleting it all. */
export async function AgenticProfilePanel({
  initialTab,
}: AgenticProfilePanelProps) {
  const user = await requireUser();
  const profile = await ensureCandidateProfile({ userId: user.id });

  const [devices, projects] = await Promise.all([
    listAgenticDevices({ candidateProfileId: profile.id }),
    listAgenticProjects({ candidateProfileId: profile.id }),
  ]);

  return (
    <AgenticProfileSections
      devices={devices}
      projects={projects}
      initialTab={initialTab}
    />
  );
}
