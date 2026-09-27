"use client";

import { CaretDown, CaretUp } from "@phosphor-icons/react";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  ASSESSMENT_EVAL_CATALOG,
  ASSESSMENT_EVAL_LEVEL_LABELS,
} from "@/lib/constants/assessment-evals";
import {
  type AssessmentEval,
  AssessmentEvalRunStatus,
  BriefCohortSortKey,
  EvalLevelMeterSize,
} from "@/lib/enums/assessment-evals";
import { AssessmentCollectionReason } from "@/lib/enums/assessments";
import { sortCohortRows } from "@/lib/helpers/assessment-evals/sort-cohort-rows";
import { toEvalRunPill } from "@/lib/helpers/assessment-evals/to-eval-run-pill";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import {
  buildOrgAssessmentEvalRoute,
  buildOrgAssessmentRoute,
} from "@/lib/helpers/routes/build-org-route";
import type {
  BriefCohortRow,
  BriefCohortSort,
  EvalCellSummary,
} from "@/lib/types/assessment-evals";
import { Badge } from "@/shadcn-components/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shadcn-components/table";
import { EvalLevelMeter } from "@/shared-components/eval-level-meter";
import { EvalRunPillLabel } from "@/shared-components/eval-run-pill-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefCohortTableProps = {
  orgSlug: string;
  rows: BriefCohortRow[];
  /** The visible evals, one column each, in catalog order. */
  columns: readonly AssessmentEval[];
  sort: BriefCohortSort;
  onSortChange: (sort: BriefCohortSort) => void;
  /** Shown only when the brief was issued at more than one version. */
  hasVersionColumn: boolean;
  /** Every collected assessment in view, which exceeds the rows when the cap bites. */
  collectedCount: number;
  serverNow: Date;
};

type SortableHeadProps = {
  label: string;
  isActive: boolean;
  /** Name sorts A to Z; every other column sorts highest or newest first. */
  isAscending: boolean;
  onSort: () => void;
};

type EvalCellProps = {
  orgSlug: string;
  assessmentId: string;
  cell: EvalCellSummary;
};

type EvalCellLinkProps = {
  href: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function isSortedBy(sort: BriefCohortSort, target: BriefCohortSort): boolean {
  return (
    sort.key === target.key &&
    (sort.key !== BriefCohortSortKey.Eval ||
      target.key !== BriefCohortSortKey.Eval ||
      sort.eval === target.eval)
  );
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SortableHead({ label, isActive, isAscending, onSort }: SortableHeadProps) {
  const Caret = isAscending ? CaretUp : CaretDown;

  return (
    <TableHead
      aria-sort={isActive ? (isAscending ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        onClick={onSort}
        className="hover:text-foreground flex cursor-pointer items-center gap-1 whitespace-nowrap"
      >
        {label}
        {isActive ? <Caret aria-hidden className="size-3" /> : null}
      </button>
    </TableHead>
  );
}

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

// A completed run reads as its meter and numeral; anything else reads as the
// same pill the answer board shows, so a cell and the board never disagree.
function EvalCell({ orgSlug, assessmentId, cell }: EvalCellProps) {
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
  const view = { eval: cell.eval, run: cell.run };
  const pill = toEvalRunPill(view);
  if (cell.run?.status !== AssessmentEvalRunStatus.Completed) {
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

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// One eval sorts at a time and nothing ranks across evals, so there is no
// overall score to sort by.
/** The brief's collected assessments with one level meter per visible eval, sortable by one eval. */
export function BriefCohortTable({
  orgSlug,
  rows,
  columns,
  sort,
  onSortChange,
  hasVersionColumn,
  collectedCount,
  serverNow,
}: BriefCohortTableProps) {
  const sortedRows = sortCohortRows({ rows, sort });

  return (
    <div className="flex flex-col">
      <Table>
        <TableHeader>
          <TableRow>
            <SortableHead
              label="Candidate"
              isActive={isSortedBy(sort, { key: BriefCohortSortKey.Name })}
              isAscending
              onSort={() => onSortChange({ key: BriefCohortSortKey.Name })}
            />
            <SortableHead
              label="Collected"
              isActive={isSortedBy(sort, { key: BriefCohortSortKey.Collected })}
              isAscending={false}
              onSort={() => onSortChange({ key: BriefCohortSortKey.Collected })}
            />
            {hasVersionColumn ? <TableHead>Version</TableHead> : null}
            {columns.map((assessmentEval) => (
              <SortableHead
                key={assessmentEval}
                label={ASSESSMENT_EVAL_CATALOG[assessmentEval].label}
                isActive={isSortedBy(sort, {
                  key: BriefCohortSortKey.Eval,
                  eval: assessmentEval,
                })}
                isAscending={false}
                onSort={() =>
                  onSortChange({ key: BriefCohortSortKey.Eval, eval: assessmentEval })
                }
              />
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {sortedRows.map(({ assessment, cells }) => (
            <TableRow key={assessment.id}>
              <TableCell className="font-medium">
                <Link
                  href={buildOrgAssessmentRoute({
                    slug: orgSlug,
                    assessmentId: assessment.id,
                  })}
                  className="cursor-pointer hover:underline"
                >
                  {assessment.candidateName}
                </Link>
              </TableCell>
              <TableCell className="text-muted-foreground whitespace-nowrap">
                <div className="flex items-center gap-2">
                  {assessment.milestones.submittedAt === null
                    ? "—"
                    : `${formatTimeDistance({ from: assessment.milestones.submittedAt, to: serverNow })} ago`}
                  {assessment.collectionReason === AssessmentCollectionReason.TimeExpired ? (
                    <Badge variant="outline" className="text-muted-foreground">
                      Time-up
                    </Badge>
                  ) : null}
                </div>
              </TableCell>
              {hasVersionColumn ? (
                <TableCell className="text-muted-foreground font-mono">
                  v{assessment.briefVersion}
                </TableCell>
              ) : null}
              {cells.map((cell) => (
                <TableCell key={cell.eval}>
                  <EvalCell orgSlug={orgSlug} assessmentId={assessment.id} cell={cell} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {collectedCount > rows.length ? (
        <p className="text-muted-foreground border-border border-t px-4 py-3 text-xs">
          Showing the newest {rows.length} of {collectedCount} collected.
        </p>
      ) : null}
    </div>
  );
}
