import { CheckCircle } from "@phosphor-icons/react/ssr";
import type { CandidateSuccessCriterion } from "@/lib/types/assessments";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SuccessCriteriaChecklistProps = {
  criteria: readonly CandidateSuccessCriterion[];
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Takes only the candidate projection, so a priority can never reach the page.
/** "What we'll check" under a brief: one line per success criterion; nothing when there are none. */
export function SuccessCriteriaChecklist({
  criteria,
}: SuccessCriteriaChecklistProps) {
  if (criteria.length === 0) return null;

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">What we’ll check</h3>
      <ul className="flex flex-col gap-1.5">
        {criteria.map((criterion) => (
          <li key={criterion.id} className="flex items-start gap-2 text-sm">
            <CheckCircle
              aria-hidden
              className="text-muted-foreground mt-0.5 size-4 shrink-0"
            />
            <span className="text-pretty">{criterion.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
