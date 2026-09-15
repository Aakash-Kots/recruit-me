import { ProfileSection } from "@/app/dashboard/components/profile-section";
import type { ResumeExperience } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProfileExperienceProps = {
  experiences: ResumeExperience[];
};

type ExperienceRowProps = {
  experience: ResumeExperience;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A UTC year, not a locale date: only the year is shown, and reading it in the
// server's timezone would drift a January start into the prior year on hydration.
/** Format an experience's span as "2021 — Present" or "2019 — 2021". */
function formatExperiencePeriod(experience: ResumeExperience): string | null {
  if (!experience.startedOn) return null;
  const start = experience.startedOn.getUTCFullYear();
  if (experience.isCurrent) return `${start} — Present`;
  if (!experience.endedOn) return `${start}`;
  return `${start} — ${experience.endedOn.getUTCFullYear()}`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ExperienceRow({ experience }: ExperienceRowProps) {
  const period = formatExperiencePeriod(experience);

  return (
    <li className="border-border/60 flex flex-col gap-1 border-t pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-medium">{experience.title}</p>
        {period ? (
          <span className="text-muted-foreground font-mono text-xs">
            {period}
          </span>
        ) : null}
      </div>
      <p className="text-muted-foreground text-sm">{experience.companyName}</p>
      {experience.description ? (
        <p className="text-muted-foreground mt-1 max-w-prose text-sm whitespace-pre-line">
          {experience.description}
        </p>
      ) : null}
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The roles read from the candidate's active resume, in display order. */
export function ProfileExperience({ experiences }: ProfileExperienceProps) {
  return (
    <ProfileSection title="Experience">
      {experiences.length > 0 ? (
        <ul className="flex flex-col gap-4">
          {experiences.map((experience) => (
            <ExperienceRow key={experience.id} experience={experience} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">
          Upload a resume to fill in your work history.
        </p>
      )}
    </ProfileSection>
  );
}
