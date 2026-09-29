import {
  COMPANY_CONTEXT_SCENE_RESUME_WINDOW_MS,
  COMPANY_DOCUMENT_LIVE_STATUSES,
} from "@/lib/constants/company-context";
import type {
  CompanyContextSceneBatch,
  CompanyDocumentSummary,
} from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveResumedCompanyContextSceneInput = {
  documents: readonly CompanyDocumentSummary[];
  /** The server's clock at render, so the server and the browser agree. */
  serverNow: Date;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// Its hold counts as already served: the viewer saw the scene before reloading.
/** The scene a reload picks back up: only a first batch still being read, and only a recent one. */
export function resolveResumedCompanyContextScene({
  documents,
  serverNow,
}: ResolveResumedCompanyContextSceneInput): CompanyContextSceneBatch | null {
  const [firstDocument] = documents;
  if (firstDocument === undefined) return null;
  const isFirstIngest = documents.every((document) =>
    COMPANY_DOCUMENT_LIVE_STATUSES.includes(document.status),
  );
  if (!isFirstIngest) return null;

  const newestCreatedAtMs = Math.max(
    ...documents.map((document) => document.createdAt.getTime()),
  );
  if (serverNow.getTime() - newestCreatedAtMs > COMPANY_CONTEXT_SCENE_RESUME_WINDOW_MS) {
    return null;
  }

  return {
    batchId: firstDocument.id,
    itemKeys: documents.map((document) => document.id),
    isHoldElapsed: true,
  };
}
