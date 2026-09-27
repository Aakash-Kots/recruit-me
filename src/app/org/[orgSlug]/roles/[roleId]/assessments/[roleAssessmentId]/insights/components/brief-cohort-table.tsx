"use client";

import { CaretDown, CaretUp } from "@phosphor-icons/react";
import Link from "next/link";
import { ASSESSMENT_EVAL_CATALOG } from "@/lib/constants/assessment-evals";
import {
  type AssessmentEval,
  BriefCohortSortKey,
} from "@/lib/enums/assessment-evals";
import { AssessmentCollectionReason } from "@/lib/enums/assessments";
import { sortCohortRows } from "@/lib/helpers/assessment-evals/sort-cohort-rows";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { buildOrgAssessmentRoute } from "@/lib/helpers/routes/build-org-route";
import type {
  BriefCohortRow,
  BriefCohortSort,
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
import { EvalCellValue } from "@/shared-components/eval-cell-value";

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
                  v{assessment.roleAssessmentVersion}
                </TableCell>
              ) : null}
              {cells.map((cell) => (
                <TableCell key={cell.eval}>
                  <EvalCellValue orgSlug={orgSlug} assessmentId={assessment.id} cell={cell} />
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
