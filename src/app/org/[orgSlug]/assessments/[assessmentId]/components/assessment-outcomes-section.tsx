import { AssessmentAnswerCard } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-answer-card";
import {
  AssessmentAnswerCardVariant,
  AssessmentDetailSection,
} from "@/lib/enums/assessments";
import type { OutcomesReading } from "@/lib/types/assessments";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentOutcomesCardProps = {
  reading: OutcomesReading;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The card answers "did it do what we asked" with the musts and a tally per
// priority; each criterion's verdict and evidence wait in the sheet.
/** The overview card for the success criteria: how many were met, by priority. */
export function AssessmentOutcomesCard({
  reading,
}: AssessmentOutcomesCardProps) {
  if (reading.variant === AssessmentAnswerCardVariant.Pending) {
    return (
      <AssessmentAnswerCard
        variant={AssessmentAnswerCardVariant.Pending}
        section={AssessmentDetailSection.Outcomes}
        pill={reading.pill}
        note={reading.note}
      />
    );
  }

  return (
    <AssessmentAnswerCard
      variant={AssessmentAnswerCardVariant.Content}
      section={AssessmentDetailSection.Outcomes}
      answer={reading.answer}
      pill={reading.pill}
      footnote={reading.footnote}
    >
      {reading.tallies.length === 0 ? null : (
        <div className="flex flex-wrap gap-1.5">
          {reading.tallies.map((tally) => (
            <StatusLabel
              key={tally.label}
              tone={tally.tone}
              label={tally.label}
            />
          ))}
        </div>
      )}
    </AssessmentAnswerCard>
  );
}
