import { AssessmentDetailBlock } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-detail-block";
import { CodeLinesEvidence } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/code-line-evidence";
import {
  CRITERION_VERDICT_LABELS,
  CRITERION_VERDICT_TONES,
  SUCCESS_CRITERION_PRIORITIES,
  SUCCESS_CRITERION_PRIORITY_LABELS,
} from "@/lib/constants/success-criteria";
import { EvalCitationKind } from "@/lib/enums/assessment-evals";
import { CriterionVerdict } from "@/lib/enums/success-criteria";
import type { OutcomeCriterionRow } from "@/lib/types/assessments";
import { ListBox, ListBoxRows } from "@/shared-components/list-box";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentOutcomesSheetProps = {
  /** In pinned order. */
  rows: OutcomeCriterionRow[];
};

type OutcomeRowProps = {
  row: OutcomeCriterionRow;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// An unverified row with a rationale was claimed met; one without was never
// answered, so there is no claim to explain.
/** Why a criterion reads as unverified, or null for any other verdict. */
function describeUnverified(row: OutcomeCriterionRow): string | null {
  if (row.verdict !== CriterionVerdict.Unverified) return null;
  return row.rationale === ""
    ? "The reviewer gave no verdict on this criterion."
    : "The reviewer said this was met but no citation checked out against the code.";
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function OutcomeRow({ row }: OutcomeRowProps) {
  const unverifiedNote = describeUnverified(row);

  return (
    <div className="flex flex-col gap-3 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-pretty">{row.text}</p>
        <span className="shrink-0">
          <StatusLabel
            tone={CRITERION_VERDICT_TONES[row.verdict]}
            label={CRITERION_VERDICT_LABELS[row.verdict]}
          />
        </span>
      </div>
      {unverifiedNote === null ? null : (
        <p className="text-muted-foreground text-xs text-pretty">
          {unverifiedNote}
        </p>
      )}
      {row.rationale === "" ? null : (
        <p className="text-muted-foreground text-sm text-pretty">
          {row.rationale}
        </p>
      )}
      {row.citations.map((citation) =>
        citation.kind === EvalCitationKind.CodeLines ? (
          <CodeLinesEvidence
            key={`${citation.path}:${citation.startLine}-${citation.endLine}`}
            citation={citation}
          />
        ) : null,
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Citations render inline rather than as evidence chips: a chip opens the eval
// inspector through search params that would close this sheet.
/** The Outcomes sheet: every criterion by priority, with its verdict, reasoning and cited code. */
export function AssessmentOutcomesSheet({
  rows,
}: AssessmentOutcomesSheetProps) {
  return SUCCESS_CRITERION_PRIORITIES.map((priority) => {
    const group = rows.filter((row) => row.priority === priority);
    if (group.length === 0) return null;
    return (
      <AssessmentDetailBlock
        key={priority}
        title={SUCCESS_CRITERION_PRIORITY_LABELS[priority]}
      >
        <ListBox>
          <ListBoxRows>
            {group.map((row) => (
              <OutcomeRow key={row.id} row={row} />
            ))}
          </ListBoxRows>
        </ListBox>
      </AssessmentDetailBlock>
    );
  });
}
