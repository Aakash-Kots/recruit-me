import type { VariantProps } from "class-variance-authority";
import { ArrowRight } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { AppRoute } from "@/lib/enums/routes";
import { GITHUB_IMPORT_BATCH_STATUS_LABELS } from "@/lib/constants/imports";
import { GithubImportBatchStatus } from "@/lib/enums/imports";
import { formatCalendarDate } from "@/lib/helpers/common/format-calendar-date";
import type { ImportBatchSummary } from "@/lib/types/imports";
import { Badge, badgeVariants } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shadcn-components/table";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ImportBatchTableProps = {
  batches: ImportBatchSummary[];
};

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The badge tone that best reads as each batch status's severity. */
function toBatchStatusBadgeVariant(
  status: GithubImportBatchStatus | null,
): BadgeVariant {
  if (status === GithubImportBatchStatus.Failed) return "destructive";
  if (status === GithubImportBatchStatus.Completed) return "default";
  return "secondary";
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Every submitted batch, most recent first, linking through to its detail. */
export function ImportBatchTable({ batches }: ImportBatchTableProps) {
  if (batches.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No batches submitted yet.
      </p>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Status</TableHead>
          <TableHead>Note</TableHead>
          <TableHead>Progress</TableHead>
          <TableHead>Searchable</TableHead>
          <TableHead>Submitted by</TableHead>
          <TableHead>When</TableHead>
          <TableHead />
        </TableRow>
      </TableHeader>
      <TableBody>
        {batches.map((batch) => (
          <TableRow key={batch.id}>
            <TableCell>
              <Badge variant={toBatchStatusBadgeVariant(batch.status)}>
                {batch.status === null
                  ? "Unknown"
                  : GITHUB_IMPORT_BATCH_STATUS_LABELS[batch.status]}
              </Badge>
            </TableCell>
            <TableCell className="max-w-64 truncate">
              {batch.note ?? (
                <span className="text-muted-foreground">—</span>
              )}
            </TableCell>
            <TableCell className="text-muted-foreground whitespace-nowrap">
              {batch.importedCount} imported · {batch.skippedCount} skipped ·{" "}
              {batch.failedCount} failed · {batch.totalCount} total
            </TableCell>
            <TableCell>
              <Badge variant={batch.isSearchableOnImport ? "default" : "outline"}>
                {batch.isSearchableOnImport ? "Searchable" : "Hidden"}
              </Badge>
            </TableCell>
            <TableCell className="text-muted-foreground">
              {batch.createdByName ?? "Deleted account"}
            </TableCell>
            <TableCell className="text-muted-foreground whitespace-nowrap">
              {formatCalendarDate(batch.createdAt)}
            </TableCell>
            <TableCell>
              <Button variant="ghost" size="icon-sm" asChild>
                <Link
                  href={`${AppRoute.DashboardImports}/${batch.id}`}
                  className="cursor-pointer"
                  aria-label="View batch"
                >
                  <ArrowRight />
                </Link>
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
