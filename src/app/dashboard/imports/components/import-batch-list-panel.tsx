import { Plus } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { ImportBatchTable } from "@/app/dashboard/imports/components/import-batch-table";
import { ImportProgressRefresher } from "@/app/dashboard/imports/components/import-progress-refresher";
import { AppRoute } from "@/lib/enums/routes";
import { requirePlatformAdmin } from "@/server/platform";
import { listImportBatches } from "@/server/services/imports/list-import-batches";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access, loads every batch, and frames the admin import list. */
export async function ImportBatchListPanel() {
  await requirePlatformAdmin();
  const batches = await listImportBatches();

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">Imports</h1>
          <p className="text-muted-foreground text-sm">
            Bulk-create candidate profiles from public GitHub logins.
          </p>
        </div>
        <Button asChild className="cursor-pointer">
          <Link href={`${AppRoute.DashboardImports}/new`}>
            <Plus />
            New batch
          </Link>
        </Button>
      </div>

      <ImportBatchTable batches={batches} />
      <ImportProgressRefresher batches={batches} />
    </div>
  );
}
