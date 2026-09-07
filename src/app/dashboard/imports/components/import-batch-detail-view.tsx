"use client";

import type { VariantProps } from "class-variance-authority";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowSquareOut, Warning } from "@phosphor-icons/react";
import { retryFailedImportItemsAction } from "@/app/dashboard/actions";
import {
  GITHUB_BASE_URL,
  GITHUB_SYNC_STATUS_LABELS,
} from "@/lib/constants/github";
import {
  ACTIVE_IMPORT_BATCH_STATUSES,
  GITHUB_IMPORT_ITEM_STATUS_LABELS,
  IMPORT_PROGRESS_REFRESH_MS,
} from "@/lib/constants/imports";
import { GithubSyncStatus } from "@/lib/enums/github";
import { GithubImportItemStatus } from "@/lib/enums/imports";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { cn } from "@/lib/helpers/common/cn";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";
import type {
  ImportBatchItemDetail,
  ImportBatchSummary,
} from "@/lib/types/imports";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Badge, badgeVariants } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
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

type ImportBatchDetailViewProps = {
  batch: ImportBatchSummary;
  items: ImportBatchItemDetail[];
};

type BadgeVariant = VariantProps<typeof badgeVariants>["variant"];

type StatusFilter = GithubImportItemStatus | "all";

type MeterSegmentProps = {
  count: number;
  total: number;
  label: string;
  colorClassName: string;
};

type BatchMeterProps = {
  batch: ImportBatchSummary;
};

type RetryPanelProps = {
  batch: ImportBatchSummary;
  retryableFailedCount: number;
  isRetrying: boolean;
  retryError: string | null;
  onRetry: () => void;
};

type ItemFilterBarProps = {
  itemCount: number;
  statusFilter: StatusFilter;
  onChange: (statusFilter: StatusFilter) => void;
};

type ImportItemTableProps = {
  items: ImportBatchItemDetail[];
};

type ExpandableDetailProps = {
  detail: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const STATUS_FILTER_ALL: StatusFilter = "all";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** The badge tone that best reads as each item outcome's severity. */
function toItemStatusBadgeVariant(
  status: GithubImportItemStatus | null,
): BadgeVariant {
  if (status === GithubImportItemStatus.Failed) return "destructive";
  if (status === GithubImportItemStatus.Imported) return "default";
  if (status === GithubImportItemStatus.Skipped) return "secondary";
  return "outline";
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function MeterSegment({ count, total, label, colorClassName }: MeterSegmentProps) {
  if (count === 0) return null;
  const widthPercent = total === 0 ? 0 : (count / total) * 100;

  return (
    <div
      className={colorClassName}
      style={{ width: `${widthPercent}%` }}
      title={`${count} ${label}`}
    />
  );
}

function RetryPanel({
  batch,
  retryableFailedCount,
  isRetrying,
  retryError,
  onRetry,
}: RetryPanelProps) {
  return (
    <div className="flex flex-col gap-4 rounded-lg border p-4">
      <BatchMeter batch={batch} />
      <div className="flex items-center justify-between gap-3">
        <span className="text-muted-foreground text-sm">
          {retryableFailedCount === 0
            ? "No retryable failures"
            : `${pluralize(retryableFailedCount, "failure")} can be retried`}
        </span>
        <Button
          variant="outline"
          className="w-fit cursor-pointer"
          disabled={retryableFailedCount === 0 || isRetrying}
          onClick={onRetry}
        >
          {isRetrying ? "Retrying…" : "Retry failed"}
        </Button>
      </div>
      {retryError === null ? null : (
        <Alert variant="destructive">
          <Warning />
          <AlertDescription>{retryError}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function ItemFilterBar({ itemCount, statusFilter, onChange }: ItemFilterBarProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm font-medium">{pluralize(itemCount, "item")}</span>
      <Select
        value={statusFilter}
        onValueChange={(value) => onChange(value as StatusFilter)}
      >
        <SelectTrigger className="w-48 cursor-pointer">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={STATUS_FILTER_ALL} className="cursor-pointer">
            All statuses
          </SelectItem>
          {Object.values(GithubImportItemStatus).map((status) => (
            <SelectItem key={status} value={status} className="cursor-pointer">
              {GITHUB_IMPORT_ITEM_STATUS_LABELS[status]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function ExpandableDetail({ detail }: ExpandableDetailProps) {
  const [isExpanded, setIsExpanded] = useState(false);

  if (detail === null) return <span className="text-muted-foreground">—</span>;

  return (
    <button
      type="button"
      onClick={() => setIsExpanded((expanded) => !expanded)}
      aria-expanded={isExpanded}
      title={isExpanded ? "Collapse" : "Show the full message"}
      className={cn(
        "hover:text-foreground cursor-pointer text-left",
        isExpanded ? "whitespace-pre-wrap" : "block w-full truncate",
      )}
    >
      {detail}
    </button>
  );
}

function ImportItemTable({ items }: ImportItemTableProps) {
  if (items.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        No items match this filter.
      </p>
    );
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Login</TableHead>
          <TableHead>Outcome</TableHead>
          <TableHead>Profile</TableHead>
          <TableHead>Sync</TableHead>
          <TableHead>Detail</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((item) => (
          <TableRow key={item.id}>
            <TableCell className="font-mono">{item.login}</TableCell>
            <TableCell>
              <Badge variant={toItemStatusBadgeVariant(item.status)}>
                {item.status === null
                  ? "Unknown"
                  : GITHUB_IMPORT_ITEM_STATUS_LABELS[item.status]}
              </Badge>
            </TableCell>
            <TableCell>
              {item.candidateProfileId === null ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                <a
                  href={`${GITHUB_BASE_URL}/${item.login}`}
                  target="_blank"
                  rel="noreferrer"
                  className="text-primary flex w-fit cursor-pointer items-center gap-1 hover:underline"
                >
                  {item.candidateDisplayName ?? item.login}
                  <ArrowSquareOut className="size-3.5" />
                </a>
              )}
            </TableCell>
            <TableCell>
              {item.githubSyncStatus === null ? (
                <span className="text-muted-foreground">—</span>
              ) : (
                GITHUB_SYNC_STATUS_LABELS[item.githubSyncStatus]
              )}
            </TableCell>
            <TableCell className="max-w-80">
              {/* The import error and the ingest error are different failures at
                  different stages, and an item can only ever carry one. */}
              <ExpandableDetail detail={item.error ?? item.githubSyncError} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function BatchMeter({ batch }: BatchMeterProps) {
  const pendingCount = Math.max(
    0,
    batch.totalCount -
      batch.importedCount -
      batch.skippedCount -
      batch.failedCount,
  );

  return (
    <div className="flex flex-col gap-2">
      <div className="bg-muted flex h-2.5 w-full overflow-hidden rounded-full">
        <MeterSegment
          count={batch.importedCount}
          total={batch.totalCount}
          label="imported"
          colorClassName="bg-primary"
        />
        <MeterSegment
          count={batch.skippedCount}
          total={batch.totalCount}
          label="skipped"
          colorClassName="bg-secondary-foreground/40"
        />
        <MeterSegment
          count={batch.failedCount}
          total={batch.totalCount}
          label="failed"
          colorClassName="bg-destructive"
        />
      </div>
      <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <span>{pluralize(batch.totalCount, "login")} total</span>
        <span>{batch.importedCount} imported</span>
        <span>{batch.skippedCount} skipped</span>
        <span>{batch.failedCount} failed</span>
        <span>{pendingCount} pending</span>
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Progress meter, status filter, item table, and retry control for one batch. */
export function ImportBatchDetailView({
  batch,
  items,
}: ImportBatchDetailViewProps) {
  const router = useRouter();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    STATUS_FILTER_ALL,
  );
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);

  const isBatchRunning =
    batch.status !== null &&
    ACTIVE_IMPORT_BATCH_STATUSES.includes(batch.status);
  const isAnySyncPending = items.some(
    (item) =>
      item.githubSyncStatus === GithubSyncStatus.Pending ||
      item.githubSyncStatus === GithubSyncStatus.Syncing,
  );
  useAutoRefresh(isBatchRunning || isAnySyncPending, IMPORT_PROGRESS_REFRESH_MS);

  const retryableFailedCount = useMemo(
    () =>
      items.filter(
        (item) =>
          item.status === GithubImportItemStatus.Failed && item.isRetryable,
      ).length,
    [items],
  );

  const filteredItems = useMemo(
    () =>
      statusFilter === STATUS_FILTER_ALL
        ? items
        : items.filter((item) => item.status === statusFilter),
    [items, statusFilter],
  );

  async function handleRetry() {
    setIsRetrying(true);
    setRetryError(null);

    const result = await retryFailedImportItemsAction({ batchId: batch.id });

    setIsRetrying(false);
    if (!result.ok) {
      setRetryError(result.error.message);
      return;
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      <RetryPanel
        batch={batch}
        retryableFailedCount={retryableFailedCount}
        isRetrying={isRetrying}
        retryError={retryError}
        onRetry={handleRetry}
      />
      <ItemFilterBar
        itemCount={filteredItems.length}
        statusFilter={statusFilter}
        onChange={setStatusFilter}
      />
      <ImportItemTable items={filteredItems} />
    </div>
  );
}
