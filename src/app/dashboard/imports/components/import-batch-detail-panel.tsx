import { ArrowLeft } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ImportBatchDetailView } from "@/app/dashboard/imports/components/import-batch-detail-view";
import { AppRoute } from "@/lib/enums/routes";
import { requirePlatformAdmin } from "@/server/platform";
import { findImportBatch } from "@/server/services/imports/find-import-batch";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ImportBatchDetailPanelProps = {
  batchId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access, loads one batch and its items, and frames the detail view. */
export async function ImportBatchDetailPanel({
  batchId,
}: ImportBatchDetailPanelProps) {
  await requirePlatformAdmin();

  const detail = await findImportBatch({ batchId });
  if (detail === null) notFound();

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          href={AppRoute.DashboardImports}
          className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer items-center gap-1.5 text-sm transition-colors"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          Back to imports
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          {detail.batch.note ?? "Import batch"}
        </h1>
      </div>

      <ImportBatchDetailView batch={detail.batch} items={detail.items} />
    </div>
  );
}
