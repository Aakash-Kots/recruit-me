import { COMPANY_DOCUMENT_STATUS_STAGES } from "@/lib/constants/company-context";
import {
  CompanyDocumentItemOrigin,
  CompanyDocumentStage,
  CompanyDocumentUploadPhase,
} from "@/lib/enums/company-context";
import { readCompanyDocumentFileFormat } from "@/lib/helpers/company-context/read-company-document-file-format";
import type {
  CompanyDocumentItem,
  CompanyDocumentPendingUpload,
  CompanyDocumentSummary,
} from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildCompanyDocumentItemsInput = {
  /** Newest first, as the server lists them. */
  documents: readonly CompanyDocumentSummary[];
  /** Newest drop first. */
  pendingUploads: readonly CompanyDocumentPendingUpload[];
};

type ToServerItemInput = {
  key: string;
  document: CompanyDocumentSummary;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toServerItem({ key, document }: ToServerItemInput): CompanyDocumentItem {
  return {
    origin: CompanyDocumentItemOrigin.Server,
    key,
    stage: COMPANY_DOCUMENT_STATUS_STAGES[document.status],
    document,
    format:
      document.originalFilename === null
        ? null
        : readCompanyDocumentFileFormat(document.originalFilename),
  };
}

// /////////////////////////////////////////////
/* Helper */
// /////////////////////////////////////////////

// The server creates a row before the browser's PUT lands, so an upload claims
// its row: one entry per file, keyed by tempId so it never remounts on handoff.
/** Merge this session's uploads into the server's documents, one row per file. */
export function buildCompanyDocumentItems({
  documents,
  pendingUploads,
}: BuildCompanyDocumentItemsInput): CompanyDocumentItem[] {
  const documentsById = new Map(documents.map((document) => [document.id, document]));
  const claimedDocumentIds = new Set(
    pendingUploads.flatMap((upload) =>
      upload.documentId === null ? [] : [upload.documentId],
    ),
  );

  const uploadItems = pendingUploads.flatMap((upload): CompanyDocumentItem[] => {
    const browserItem = {
      origin: CompanyDocumentItemOrigin.Browser,
      key: upload.tempId,
      filename: upload.filename,
      byteSize: upload.byteSize,
      format: upload.format,
    } as const;

    switch (upload.phase) {
      case CompanyDocumentUploadPhase.Uploading:
        return [
          { ...browserItem, stage: CompanyDocumentStage.Uploading, errorMessage: null },
        ];
      case CompanyDocumentUploadPhase.Failed:
        return [
          {
            ...browserItem,
            stage: CompanyDocumentStage.NotUploaded,
            errorMessage: upload.errorMessage,
          },
        ];
      case CompanyDocumentUploadPhase.Confirmed:
      case CompanyDocumentUploadPhase.Listed: {
        const document = documentsById.get(upload.documentId);
        if (document !== undefined) {
          return [toServerItem({ key: upload.tempId, document })];
        }
        // Listed and now gone means someone deleted it, so it must not resurface.
        return upload.phase === CompanyDocumentUploadPhase.Confirmed
          ? [{ ...browserItem, stage: CompanyDocumentStage.Queued, errorMessage: null }]
          : [];
      }
    }
  });

  const documentItems = documents
    .filter((document) => !claimedDocumentIds.has(document.id))
    .map((document) => toServerItem({ key: document.id, document }));

  return [...uploadItems, ...documentItems];
}
