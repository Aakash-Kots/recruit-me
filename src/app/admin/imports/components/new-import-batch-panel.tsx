import { ArrowLeft } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { NewImportBatchForm } from "@/app/admin/imports/components/new-import-batch-form";
import { AppRoute } from "@/lib/enums/routes";
import { requirePlatformAdmin } from "@/server/platform";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gates access, then frames the paste-and-preview form for a new batch. */
export async function NewImportBatchPanel() {
  await requirePlatformAdmin();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Link
          href={AppRoute.AdminImports}
          className="text-muted-foreground hover:text-foreground flex w-fit cursor-pointer items-center gap-1.5 text-sm transition-colors"
        >
          <ArrowLeft aria-hidden className="size-3.5" />
          Back to imports
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">New batch</h1>
        <p className="text-muted-foreground text-sm">
          Paste GitHub logins, profile URLs, or @handles — one per line or
          separated by commas.
        </p>
      </div>

      <NewImportBatchForm />
    </div>
  );
}
