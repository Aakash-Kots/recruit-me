import type { Metadata } from "next";
import { NewImportBatchPanel } from "@/app/admin/imports/components/new-import-batch-panel";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "New import · recruit-me admin" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Where an admin pastes GitHub logins to open a new import batch. */
export default function NewImportBatchPage() {
  return <NewImportBatchPanel />;
}
