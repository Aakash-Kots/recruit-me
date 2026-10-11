import Link from "next/link";
import type { ReactNode } from "react";
import { ASSESSMENT_EVAL_LEVEL_LABELS } from "@/lib/constants/assessment-evals";
import {
  AssessmentEvalRunStatus,
  EvalLevelMeterSize,
} from "@/lib/enums/assessment-evals";
import { toEvalRunPill } from "@/lib/helpers/assessment-evals/to-eval-run-pill";
import { buildOrgAssessmentEvalRoute } from "@/lib/helpers/routes/build-org-route";
import type { EvalCellSummary } from "@/lib/types/assessment-evals";
import { EvalLevelMeter } from "@/shared-components/eval-level-meter";
import { EvalRunPillLabel } from "@/shared-components/eval-run-pill-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EvalCellValueProps = {
  orgSlug: string;
  assessmentId: string;
  cell: EvalCellSummary;
};

type EvalCellLinkProps = {
  href: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function EvalCellLink({ href, children }: EvalCellLinkProps) {
  return (
    <Link
      href={href}
      className="focus-visible:ring-ring/50 flex w-fit cursor-pointer items-center gap-2 rounded-sm outline-none hover:underline focus-visible:ring-[3px]"
    >
      {children}
    </Link>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A completed run reads as its meter and numeral; anything else reads as the
// same pill the answer board shows, so a cell and the board never disagree.
/** One eval of one assessment as a table cell value, linking to the eval's report. */
export function EvalCellValue({
  orgSlug,
  assessmentId,
  cell,
}: EvalCellValueProps) {
  if (!cell.isVisible) {
    return (
      <span className="text-muted-foreground">
        <span aria-hidden>—</span>
        <span className="sr-only">Off</span>
      </span>
    );
  }

  const href = buildOrgAssessmentEvalRoute({
    slug: orgSlug,
    assessmentId,
    eval: cell.eval,
  });
  const view = { eval: cell.eval, run: cell.run, awaitingUpstream: null };
  const pill = toEvalRunPill(view);
  if (
    cell.run?.status !== AssessmentEvalRunStatus.Completed ||
    cell.run.isInCalibration
  ) {
    return (
      <EvalCellLink href={href}>
        {pill === null ? null : <EvalRunPillLabel view={view} pill={pill} />}
      </EvalCellLink>
    );
  }

  const { level } = cell.run;
  return (
    <EvalCellLink href={href}>
      <EvalLevelMeter level={level} size={EvalLevelMeterSize.Compact} />
      <span className="font-mono text-sm tabular-nums">{level}</span>
      <span className="sr-only">{ASSESSMENT_EVAL_LEVEL_LABELS[level - 1]}</span>
      {pill === null ? null : <EvalRunPillLabel view={view} pill={pill} />}
    </EvalCellLink>
  );
}
