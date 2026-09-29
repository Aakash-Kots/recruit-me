import { AgenticIntro } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-intro";
import { AgenticProfileSections } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-profile-sections";
import { requireUser } from "@/server/auth";
import { listAgenticDevices } from "@/server/services/agentic-profile/list-agentic-devices";
import { listAgenticProjects } from "@/server/services/agentic-profile/list-agentic-projects";
import { ensureCandidateProfile } from "@/server/services/candidate-profile/ensure-candidate-profile";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Agentic profile management: consent and connect, devices, captured projects, and deleting it all. */
export async function AgenticProfilePanel() {
  const user = await requireUser();
  const profile = await ensureCandidateProfile({ userId: user.id });

  const [devices, projects] = await Promise.all([
    listAgenticDevices({ candidateProfileId: profile.id }),
    listAgenticProjects({ candidateProfileId: profile.id }),
  ]);

  return (
    <div className="flex w-full flex-col gap-6">
      <AgenticIntro />
      <AgenticProfileSections devices={devices} projects={projects} />
    </div>
  );
}
