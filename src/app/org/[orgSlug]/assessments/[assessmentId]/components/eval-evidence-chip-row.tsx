import {
  EvalEvidenceChip,
  EvalMomentChip,
} from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-evidence-chip";
import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import { describeCitationChip } from "@/lib/helpers/assessment-evals/describe-citation-chip";
import type {
  EvalEvidenceChipContext,
  EvalReportEvidence,
} from "@/lib/types/assessment-evals";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalEvidenceChipRowProps = {
  evidence: EvalReportEvidence[];
  chipContext: EvalEvidenceChipContext;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The evidence one finding or dimension cites, as a wrapping row of chips. */
export function EvalEvidenceChipRow({
  evidence,
  chipContext: { defaultEvidenceId, displayTimeZone },
}: EvalEvidenceChipRowProps) {
  if (evidence.length === 0) return null;

  return (
    <ul aria-label="Evidence" className="flex flex-wrap gap-1.5">
      {evidence.map(({ id, citation }) => {
        const chip = describeCitationChip({ citation, displayTimeZone });
        return (
          <li key={id} className="min-w-0">
            {citation.kind === EvalCitationKind.Moment ? (
              <EvalMomentChip at={citation.at} chip={chip} />
            ) : (
              <EvalEvidenceChip
                evidenceId={id}
                kind={citation.kind}
                chip={chip}
                isDefault={id === defaultEvidenceId}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
