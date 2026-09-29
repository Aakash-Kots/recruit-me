import type { DocumentRevision } from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResolveDocumentRevisionInput = {
  /** Null before the first ingest, which therefore always becomes version 1. */
  previousContentHash: string | null;
  previousVersion: number;
  nextContentHash: string;
};

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

/** Whether new markdown changes a document, and the version it becomes. */
export function resolveDocumentRevision({
  previousContentHash,
  previousVersion,
  nextContentHash,
}: ResolveDocumentRevisionInput): DocumentRevision {
  return previousContentHash === nextContentHash
    ? { isChanged: false, version: previousVersion }
    : { isChanged: true, version: previousVersion + 1 };
}
