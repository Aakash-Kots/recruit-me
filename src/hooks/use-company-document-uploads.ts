"use client";

import { useRef, useState } from "react";
import {
  confirmCompanyDocumentUpload,
  deleteCompanyDocumentAction,
  requestCompanyDocumentUpload,
} from "@/app/org/[orgSlug]/actions";
import {
  COMPANY_DOCUMENT_UPLOAD_INTERRUPTED_MESSAGE,
  COMPANY_DOCUMENT_UPLOAD_PARALLELISM,
} from "@/lib/constants/company-context";
import { CompanyDocumentUploadPhase } from "@/lib/enums/company-context";
import { runWithParallelism } from "@/lib/helpers/common/run-with-parallelism";
import { markListedCompanyDocumentUploads } from "@/lib/helpers/company-context/mark-listed-company-document-uploads";
import { precheckCompanyDocumentFile } from "@/lib/helpers/company-context/precheck-company-document-file";
import { readCompanyDocumentFileFormat } from "@/lib/helpers/company-context/read-company-document-file-format";
import type {
  CompanyDocumentPendingUpload,
  CompanyDocumentUploadFile,
  CompanySourceSummary,
} from "@/lib/types/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UseCompanyDocumentUploadsInput = {
  organizationId: string;
  /** The server's sources as props deliver them, never the optimistic copy. */
  serverSources: CompanySourceSummary[];
  /** Fires when uploads start or all finish, so a caller can hold navigation until they land. */
  onUploadingChange: ((isUploading: boolean) => void) | null;
};

type AcceptedUpload = {
  uploadFile: CompanyDocumentUploadFile;
  file: File;
  canonicalContentType: string;
};

type FailUploadInput = {
  uploadFile: CompanyDocumentUploadFile;
  documentId: string | null;
  errorMessage: string;
};

type CompanyDocumentUploadStart = {
  /** One per picked file, refused ones included, newest drop first. */
  itemKeys: string[];
  acceptedCount: number;
};

type CompanyDocumentUploads = {
  /** Newest drop first. */
  pendingUploads: CompanyDocumentPendingUpload[];
  startUploads: (files: File[]) => CompanyDocumentUploadStart;
  dismissUploads: (tempIds: readonly string[]) => void;
  /** Drops everything no longer uploading, for when the documents behind them are gone. */
  forgetFinishedUploads: () => void;
};

// /////////////////////////////////////////////
/* Hook */
// /////////////////////////////////////////////

// Bytes go straight from the browser to storage; the server only issues the ticket and confirms.
/** Uploads picked company documents and tracks each file until the server lists its row. */
export function useCompanyDocumentUploads({
  organizationId,
  serverSources,
  onUploadingChange,
}: UseCompanyDocumentUploadsInput): CompanyDocumentUploads {
  const [pendingUploads, setPendingUploads] = useState<CompanyDocumentPendingUpload[]>([]);
  // A ref, not state: it only decides when to tell the caller, never what renders.
  const inFlightCountRef = useRef(0);

  // Adjusts state during render rather than in an effect; returns the same
  // array once nothing is left to mark, so it settles in one extra pass.
  const markedUploads = markListedCompanyDocumentUploads({
    pendingUploads,
    serverDocumentIds: new Set(
      serverSources.flatMap((source) => source.documents.map((document) => document.id)),
    ),
  });
  if (markedUploads !== pendingUploads) setPendingUploads(markedUploads);

  function changeInFlightCount(delta: number) {
    const wasUploading = inFlightCountRef.current > 0;
    inFlightCountRef.current += delta;
    const isUploading = inFlightCountRef.current > 0;
    if (wasUploading !== isUploading) onUploadingChange?.(isUploading);
  }

  function replacePendingUpload(nextUpload: CompanyDocumentPendingUpload) {
    setPendingUploads((current) =>
      current.map((upload) => (upload.tempId === nextUpload.tempId ? nextUpload : upload)),
    );
  }

  function failUpload({ uploadFile, documentId, errorMessage }: FailUploadInput) {
    replacePendingUpload({
      ...uploadFile,
      phase: CompanyDocumentUploadPhase.Failed,
      documentId,
      errorMessage,
    });
    if (documentId === null) return;
    // The ticket already created a pending row; best effort, since the failed
    // upload keeps hiding it either way.
    deleteCompanyDocumentAction({ organizationId, documentId }).catch(() => undefined);
  }

  async function uploadDocument({ uploadFile, file, canonicalContentType }: AcceptedUpload) {
    let documentId: string | null = null;
    try {
      const ticket = await requestCompanyDocumentUpload({
        organizationId,
        originalFilename: file.name,
        contentType: file.type,
        byteSize: file.size,
      });
      if (!ticket.ok) {
        failUpload({ uploadFile, documentId, errorMessage: ticket.error.message });
        return;
      }
      documentId = ticket.data.documentId;
      replacePendingUpload({
        ...uploadFile,
        phase: CompanyDocumentUploadPhase.Uploading,
        documentId,
      });

      // Straight to storage: routing bytes through a server action would put
      // every upload under the platform's request body limit.
      const uploaded = await fetch(ticket.data.uploadUrl, {
        method: "PUT",
        body: file,
        headers: { "content-type": canonicalContentType },
      });
      if (!uploaded.ok) {
        failUpload({
          uploadFile,
          documentId,
          errorMessage: COMPANY_DOCUMENT_UPLOAD_INTERRUPTED_MESSAGE,
        });
        return;
      }

      const confirmed = await confirmCompanyDocumentUpload({ organizationId, documentId });
      if (!confirmed.ok) {
        failUpload({ uploadFile, documentId, errorMessage: confirmed.error.message });
        return;
      }

      replacePendingUpload({
        ...uploadFile,
        phase: CompanyDocumentUploadPhase.Confirmed,
        documentId,
      });
    } catch {
      // A dropped connection or blocked storage host rejects rather than
      // returning a failed response, so it would otherwise fail silently.
      failUpload({
        uploadFile,
        documentId,
        errorMessage: COMPANY_DOCUMENT_UPLOAD_INTERRUPTED_MESSAGE,
      });
    } finally {
      changeInFlightCount(-1);
    }
  }

  function startUploads(files: File[]): CompanyDocumentUploadStart {
    const checkedUploads = files.map((file) => ({
      uploadFile: {
        tempId: crypto.randomUUID(),
        filename: file.name,
        byteSize: file.size,
        format: readCompanyDocumentFileFormat(file.name),
      },
      file,
      precheck: precheckCompanyDocumentFile(file),
    }));
    const acceptedUploads = checkedUploads.flatMap(
      ({ uploadFile, file, precheck }): AcceptedUpload[] =>
        precheck.isAccepted
          ? [{ uploadFile, file, canonicalContentType: precheck.canonicalContentType }]
          : [],
    );

    setPendingUploads((current) => [
      ...checkedUploads.map(
        ({ uploadFile, precheck }): CompanyDocumentPendingUpload =>
          precheck.isAccepted
            ? { ...uploadFile, phase: CompanyDocumentUploadPhase.Uploading, documentId: null }
            : {
                ...uploadFile,
                phase: CompanyDocumentUploadPhase.Failed,
                documentId: null,
                errorMessage: precheck.errorMessage,
              },
      ),
      ...current,
    ]);

    if (acceptedUploads.length > 0) {
      changeInFlightCount(acceptedUploads.length);
      void runWithParallelism({
        items: acceptedUploads,
        limit: COMPANY_DOCUMENT_UPLOAD_PARALLELISM,
        run: uploadDocument,
      });
    }

    return {
      itemKeys: checkedUploads.map(({ uploadFile }) => uploadFile.tempId),
      acceptedCount: acceptedUploads.length,
    };
  }

  function dismissUploads(tempIds: readonly string[]) {
    setPendingUploads((current) =>
      current.filter((upload) => !tempIds.includes(upload.tempId)),
    );
  }

  function forgetFinishedUploads() {
    setPendingUploads((current) =>
      current.filter((upload) => upload.phase === CompanyDocumentUploadPhase.Uploading),
    );
  }

  return { pendingUploads, startUploads, dismissUploads, forgetFinishedUploads };
}
