import { EvalEvidenceChip } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/eval-evidence-chip";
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
  chipContext: { defaultEvidenceId, displayTimeZone, clockStartedAt },
}: EvalEvidenceChipRowProps) {
  if (evidence.length === 0) return null;

  return (
    <ul aria-label="Evidence" className="flex flex-wrap gap-1.5">
      {evidence.map(({ id, citation }) => (
        <li key={id} className="min-w-0">
          <EvalEvidenceChip
            evidenceId={id}
            kind={citation.kind}
            chip={describeCitationChip({ citation, displayTimeZone, clockStartedAt })}
            isDefault={id === defaultEvidenceId}
          />
        </li>
      ))}
    </ul>
  );
}
