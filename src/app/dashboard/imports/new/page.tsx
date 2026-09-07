import type { Metadata } from "next";
import { NewImportBatchPanel } from "@/app/dashboard/imports/components/new-import-batch-panel";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "New import · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Where an admin pastes GitHub logins to open a new import batch. */
export default function NewImportBatchPage() {
  return <NewImportBatchPanel />;
}
