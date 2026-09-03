import type {
  ProfileCompleteness,
  ProfileCompletenessSignals,
  ProfileCompletenessStep,
} from "@/lib/types/candidate-profile";

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Turn the presence signals into a checklist and an overall percentage. */
export function computeProfileCompleteness(
  signals: ProfileCompletenessSignals,
): ProfileCompleteness {
  const steps: ProfileCompletenessStep[] = [
    { label: "Connect GitHub", isComplete: signals.hasGithubConnection },
    { label: "Upload a resume", isComplete: signals.hasActiveResume },
    { label: "List your skills", isComplete: signals.hasSkills },
    { label: "Add your education", isComplete: signals.hasEducation },
    { label: "Appear in search", isComplete: signals.isSearchable },
  ];

  const completedCount = steps.filter((step) => step.isComplete).length;
  const totalCount = steps.length;

  return {
    steps,
    completedCount,
    totalCount,
    percentComplete: Math.round((completedCount / totalCount) * 100),
  };
}
