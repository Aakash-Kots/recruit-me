import {
  CompanyDocumentItemOrigin,
  CompanyDocumentStage,
  CompanyDocumentStatus,
  CompanyDocumentType,
  CompanyDocumentUploadPhase,
} from "@/lib/enums/company-context";
import type {
  CompanyDocumentItem,
  CompanyDocumentPendingUpload,
  CompanyDocumentSummary,
} from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BuildTestDocumentInput = {
  id: string;
  status?: CompanyDocumentStatus;
  createdAt?: Date;
};

type BuildTestUploadInput =
  | { tempId: string; phase: CompanyDocumentUploadPhase.Uploading; documentId?: string | null }
  | { tempId: string; phase: CompanyDocumentUploadPhase.Failed; documentId?: string | null }
  | {
      tempId: string;
      phase: CompanyDocumentUploadPhase.Confirmed | CompanyDocumentUploadPhase.Listed;
      documentId: string;
    };

type BuildTestItemInput = {
  key: string;
  stage: CompanyDocumentStage;
};

// /////////////////////////////////////////////
/* Fixtures */
// /////////////////////////////////////////////

/** A server document with the fields the editor reads. */
export function buildTestDocument({
  id,
  status = CompanyDocumentStatus.Parsed,
  createdAt = new Date("2026-09-28T12:00:00Z"),
}: BuildTestDocumentInput): CompanyDocumentSummary {
  return {
    id,
    title: `Title ${id}`,
    originalFilename: `${id}.pdf`,
    status,
    documentType: CompanyDocumentType.Other,
    byteSize: 1_024,
    version: 1,
    isTruncated: false,
    createdAt,
    parsedAt: null,
    chunkCount: 0,
  };
}

/** A pending browser upload in the given phase. */
export function buildTestUpload(input: BuildTestUploadInput): CompanyDocumentPendingUpload {
  const file = {
    tempId: input.tempId,
    filename: `${input.tempId}.pdf`,
    byteSize: 2_048,
    format: null,
  };
  switch (input.phase) {
    case CompanyDocumentUploadPhase.Uploading:
      return { ...file, phase: input.phase, documentId: input.documentId ?? null };
    case CompanyDocumentUploadPhase.Failed:
      return {
        ...file,
        phase: input.phase,
        documentId: input.documentId ?? null,
        errorMessage: "Upload interrupted",
      };
    case CompanyDocumentUploadPhase.Confirmed:
    case CompanyDocumentUploadPhase.Listed:
      return { ...file, phase: input.phase, documentId: input.documentId };
  }
}

/** A browser item at the given stage. */
export function buildTestItem({ key, stage }: BuildTestItemInput): CompanyDocumentItem {
  return {
    origin: CompanyDocumentItemOrigin.Browser,
    key,
    stage,
    filename: `${key}.pdf`,
    byteSize: 2_048,
    format: null,
    errorMessage: null,
  };
}
