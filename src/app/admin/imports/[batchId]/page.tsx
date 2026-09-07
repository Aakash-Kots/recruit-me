import type { Metadata } from "next";
import { ImportBatchDetailPanel } from "@/app/admin/imports/components/import-batch-detail-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ImportBatchDetailPageProps = {
  params: Promise<{ batchId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Import batch · recruit-me admin" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One import batch's progress and the outcome of every login inside it. */
export default async function ImportBatchDetailPage({
  params,
}: ImportBatchDetailPageProps) {
  const { batchId } = await params;

  return <ImportBatchDetailPanel batchId={batchId} />;
}
