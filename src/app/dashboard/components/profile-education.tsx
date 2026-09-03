import { ProfileSection } from "@/app/dashboard/components/profile-section";
import type { ResumeEducation } from "@/server/db/types";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ProfileEducationProps = {
  education: ResumeEducation[];
};

type EducationRowProps = {
  entry: ResumeEducation;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// A UTC year, not a locale date: only the year is shown, and reading it in the
// server's timezone would drift a January date into the prior year on hydration.
/** Format an education entry's span as "2015 — 2019", or a single endpoint. */
function formatEducationPeriod(entry: ResumeEducation): string | null {
  const start = entry.startedOn?.getUTCFullYear() ?? null;
  const end = entry.endedOn?.getUTCFullYear() ?? null;
  if (start !== null && end !== null) return `${start} — ${end}`;
  if (end !== null) return `${end}`;
  if (start !== null) return `${start}`;
  return null;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function EducationRow({ entry }: EducationRowProps) {
  const period = formatEducationPeriod(entry);
  const credential = [entry.credential, entry.fieldOfStudy]
    .filter((part) => part !== null)
    .join(", ");

  return (
    <li className="border-border/60 flex flex-col gap-1 border-t pt-4 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm font-medium">{entry.institution}</p>
        {period ? (
          <span className="text-muted-foreground font-mono text-xs">
            {period}
          </span>
        ) : null}
      </div>
      {credential ? (
        <p className="text-muted-foreground text-sm">{credential}</p>
      ) : null}
    </li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The schools and credentials read from the candidate's active resume. */
export function ProfileEducation({ education }: ProfileEducationProps) {
  return (
    <ProfileSection title="Education">
      {education.length > 0 ? (
        <ul className="flex flex-col gap-4">
          {education.map((entry) => (
            <EducationRow key={entry.id} entry={entry} />
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-sm">
          Education appears here once your resume is parsed.
        </p>
      )}
    </ProfileSection>
  );
}
