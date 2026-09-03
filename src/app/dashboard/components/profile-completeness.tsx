import { CheckCircle, Circle } from "@phosphor-icons/react/ssr";
import { ProfileSection } from "@/app/dashboard/components/profile-section";
import type { ProfileCompleteness as ProfileCompletenessData } from "@/lib/types/candidate-profile";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProfileCompletenessProps = {
  completeness: ProfileCompletenessData;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A progress bar and checklist of what still strengthens the profile. */
export function ProfileCompleteness({
  completeness,
}: ProfileCompletenessProps) {
  return (
    <ProfileSection
      title="Profile strength"
      description={`${completeness.completedCount} of ${completeness.totalCount} complete`}
    >
      <div className="flex flex-col gap-4">
        <div
          className="bg-muted h-2 w-full overflow-hidden rounded-full"
          role="progressbar"
          aria-valuenow={completeness.percentComplete}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="bg-primary h-full rounded-full transition-all"
            style={{ width: `${completeness.percentComplete}%` }}
          />
        </div>

        <ul className="flex flex-col gap-2">
          {completeness.steps.map((step) => (
            <li
              key={step.label}
              className="flex items-center gap-2 text-sm"
            >
              {step.isComplete ? (
                <CheckCircle
                  weight="fill"
                  className="text-primary size-4 shrink-0"
                />
              ) : (
                <Circle className="text-muted-foreground size-4 shrink-0" />
              )}
              <span
                className={
                  step.isComplete ? "" : "text-muted-foreground"
                }
              >
                {step.label}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </ProfileSection>
  );
}
