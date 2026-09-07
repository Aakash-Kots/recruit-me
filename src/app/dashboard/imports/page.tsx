import type { Metadata } from "next";
import { ImportBatchListPanel } from "@/app/dashboard/imports/components/import-batch-list-panel";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Imports · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Every batch of GitHub logins an admin has submitted for import. */
export default function AdminImportsPage() {
  return <ImportBatchListPanel />;
}
