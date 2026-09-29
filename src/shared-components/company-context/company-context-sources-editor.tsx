"use client";

import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import { useState, type ReactNode } from "react";
import {
  deleteCompanyDocumentAction,
  deleteCompanySourceAction,
  updateCompanyDocumentTypeAction,
} from "@/app/org/[orgSlug]/actions";
import { useCompanyContextScene } from "@/hooks/use-company-context-scene";
import { useCompanyDocumentUploads } from "@/hooks/use-company-document-uploads";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { useRefreshWhileLive } from "@/hooks/use-refresh-while-live";
import {
  COMPANY_CONTEXT_STATUS_POLL_MS,
  COMPANY_DOCUMENT_POLLED_STAGES,
  COMPANY_DOCUMENT_STATUS_STAGES,
} from "@/lib/constants/company-context";
import {
  CompanyContextEditorPlacement,
  CompanyContextView,
  CompanyDocumentDropzoneVariant,
  CompanyDocumentItemOrigin,
  CompanyDocumentListMode,
  CompanyDocumentStage,
  CompanyDocumentType,
  CompanySourceKind,
  CompanySourceStatus,
} from "@/lib/enums/company-context";
import { buildCompanyDocumentItems } from "@/lib/helpers/company-context/build-company-document-items";
import type {
  CompanyDocumentBrowserItem,
  CompanyDocumentSummary,
  CompanySourceSummary,
} from "@/lib/types/company-context";
import { CompanyContextSceneOverlay } from "@/shared-components/company-context/company-context-scene-overlay";
import { CompanyDocumentDropzone } from "@/shared-components/company-context/company-document-dropzone";
import { CompanyDocumentLibraryHeader } from "@/shared-components/company-context/company-document-library-header";
import { CompanyDocumentList } from "@/shared-components/company-context/company-document-list";
import { CompanyDocumentUploadDialog } from "@/shared-components/company-context/company-document-upload-dialog";
import { CompanyDocumentsCard } from "@/shared-components/company-context/company-documents-card";
import { CompanyWebsitesCard } from "@/shared-components/company-context/company-websites-card";
import { ConfirmActionDialog } from "@/shared-components/confirm-action-dialog";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyContextSourcesEditorProps =
  | {
      placement: CompanyContextEditorPlacement.Settings;
      organizationId: string;
      sources: CompanySourceSummary[];
      /** The server's clock at render, to tell a fresh upload from a stale one after a reload. */
      serverNow: Date;
    }
  | {
      placement: CompanyContextEditorPlacement.Onboarding;
      organizationId: string;
      sources: CompanySourceSummary[];
      serverNow: Date;
      /** Fires when uploads start or all finish, so the step can hold navigation until they land. */
      onUploadingChange: (isUploading: boolean) => void;
    };

type CompanyContextViewSwitchProps = {
  view: CompanyContextView;
  children: ReactNode;
};

type SettingsFaceProps = {
  /** Never Scene: the scene plays in a full-screen overlay above the page. */
  view: CompanyContextView;
  header: ReactNode;
  dropzone: ReactNode;
  libraryList: ReactNode;
  onFilesDropped: (files: File[]) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const VIEW_SWAP_TRANSITION: Transition = { duration: 0.2, ease: "easeOut" };

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// One view at a time: the old face fades out before the next builds in.
function CompanyContextViewSwitch({ view, children }: CompanyContextViewSwitchProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <AnimatePresence initial={false} mode="wait">
      <motion.div
        key={view}
        initial={prefersReducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={prefersReducedMotion ? undefined : { opacity: 0 }}
        transition={VIEW_SWAP_TRANSITION}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}

// Settings keeps one card mounted across every view so its header never jumps.
function SettingsFace({
  view,
  header,
  dropzone,
  libraryList,
  onFilesDropped,
}: SettingsFaceProps) {
  const body = (
    <CompanyContextViewSwitch view={view}>
      {view === CompanyContextView.Library ? libraryList : <div className="p-3">{dropzone}</div>}
    </CompanyContextViewSwitch>
  );

  return view === CompanyContextView.Library ? (
    <CompanyDocumentsCard isDropTarget onFilesDropped={onFilesDropped} header={header}>
      {body}
    </CompanyDocumentsCard>
  ) : (
    <CompanyDocumentsCard isDropTarget={false} header={header}>
      {body}
    </CompanyDocumentsCard>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A lone drop area until the first upload, a full-screen reading scene while that
// batch lands, then one library card that takes further drops through a dialog or onto itself.
/** Uploads, lists, re-types and removes a workspace's company documents, and manages the websites it reads. */
export function CompanyContextSourcesEditor(props: CompanyContextSourcesEditorProps) {
  const { placement, organizationId, sources: serverSources, serverNow } = props;
  const { state: sources, commit } = useOptimisticAction(serverSources);
  const uploads = useCompanyDocumentUploads({
    organizationId,
    serverSources,
    onUploadingChange:
      props.placement === CompanyContextEditorPlacement.Onboarding
        ? props.onUploadingChange
        : null,
  });
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [documentToDelete, setDocumentToDelete] = useState<CompanyDocumentSummary | null>(null);
  // Separate from the target so the title survives the dialog's exit animation.
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [sourceToRemove, setSourceToRemove] = useState<CompanySourceSummary | null>(null);

  // Only uploads play the reading scene and fill the library; synced sources list their own pages.
  const uploadSource =
    sources.find((source) => source.kind === CompanySourceKind.Upload) ?? null;
  const documents = uploadSource?.documents ?? [];
  const items = buildCompanyDocumentItems({
    documents,
    pendingUploads: uploads.pendingUploads,
  });
  const scene = useCompanyContextScene({
    items,
    initialDocuments: serverSources.flatMap((source) =>
      source.kind === CompanySourceKind.Upload ? source.documents : [],
    ),
    serverNow,
  });
  const syncedSources = sources.filter((source) => source.kind !== CompanySourceKind.Upload);

  // The list only staggers in when it takes over from another view, never on page load.
  const [initialView] = useState(scene.view);
  const [hasSwitchedView, setHasSwitchedView] = useState(false);
  if (!hasSwitchedView && scene.view !== initialView) setHasSwitchedView(true);

  useRefreshWhileLive({
    isLive:
      items.some((item) => COMPANY_DOCUMENT_POLLED_STAGES.includes(item.stage)) ||
      syncedSources.some(
        (source) =>
          source.status === CompanySourceStatus.Syncing ||
          source.documents.some((document) =>
            COMPANY_DOCUMENT_POLLED_STAGES.includes(
              COMPANY_DOCUMENT_STATUS_STAGES[document.status],
            ),
          ),
      ),
    intervalMs: COMPANY_CONTEXT_STATUS_POLL_MS,
  });

  // The drop area stays put under the scene, so the library's reveal is the only swap.
  const pageView =
    scene.view === CompanyContextView.Scene ? CompanyContextView.Empty : scene.view;
  const rejectedItems = items.flatMap((item): CompanyDocumentBrowserItem[] =>
    item.origin === CompanyDocumentItemOrigin.Browser &&
    item.stage === CompanyDocumentStage.NotUploaded
      ? [item]
      : [],
  );

  function handleFilesSelected(files: File[]) {
    const { itemKeys, acceptedCount } = uploads.startUploads(files);
    if (scene.view === CompanyContextView.Empty && acceptedCount > 0) {
      scene.startScene(itemKeys);
    } else if (scene.view === CompanyContextView.Scene) {
      scene.extendScene(itemKeys);
    }
  }

  function handleTypeChange(target: CompanyDocumentSummary, documentType: CompanyDocumentType) {
    if (documentType === target.documentType) return;

    commit({
      apply: (current) =>
        current.map((source) => ({
          ...source,
          documents: source.documents.map((document) =>
            document.id === target.id ? { ...document, documentType } : document,
          ),
        })),
      action: () =>
        updateCompanyDocumentTypeAction({
          organizationId,
          documentId: target.id,
          documentType,
        }),
    });
  }

  function handleConfirmDeleteDocument(target: CompanyDocumentSummary) {
    setIsDeleteDialogOpen(false);
    commit({
      apply: (current) =>
        current.map((source) => ({
          ...source,
          documents: source.documents.filter((document) => document.id !== target.id),
        })),
      action: () => deleteCompanyDocumentAction({ organizationId, documentId: target.id }),
    });
  }

  function handleConfirmRemoveSource(target: CompanySourceSummary) {
    setSourceToRemove(null);
    uploads.forgetFinishedUploads();
    commit({
      apply: (current) => current.filter((source) => source.id !== target.id),
      action: () => deleteCompanySourceAction({ organizationId, sourceId: target.id }),
    });
  }

  const libraryHeader = (
    <CompanyDocumentLibraryHeader
      placement={placement}
      library={
        scene.view === CompanyContextView.Library
          ? {
              documentCount: documents.length,
              onAddDocuments: () => setIsUploadDialogOpen(true),
              onRemoveAll: () => {
                if (uploadSource !== null) setSourceToRemove(uploadSource);
              },
            }
          : null
      }
    />
  );
  const libraryList = (
    <CompanyDocumentList
      mode={CompanyDocumentListMode.Editable}
      items={items}
      shouldReveal={hasSwitchedView}
      onTypeChange={({ item, documentType }) => handleTypeChange(item.document, documentType)}
      onDelete={(item) => {
        setDocumentToDelete(item.document);
        setIsDeleteDialogOpen(true);
      }}
      onDismiss={(item) => uploads.dismissUploads([item.key])}
    />
  );
  const dropzone = (
    <CompanyDocumentDropzone
      variant={CompanyDocumentDropzoneVariant.Hero}
      onFilesSelected={handleFilesSelected}
      rejectedItems={rejectedItems}
      onDismissRejected={() => uploads.dismissUploads(rejectedItems.map((item) => item.key))}
    />
  );

  return (
    <>
      <div className="flex flex-col gap-4">
        {placement === CompanyContextEditorPlacement.Settings ? (
          <SettingsFace
            view={pageView}
            header={libraryHeader}
            dropzone={dropzone}
            libraryList={libraryList}
            onFilesDropped={handleFilesSelected}
          />
        ) : (
          <CompanyContextViewSwitch view={pageView}>
            {pageView === CompanyContextView.Library ? (
              <CompanyDocumentsCard
                isDropTarget
                onFilesDropped={handleFilesSelected}
                header={libraryHeader}
              >
                {libraryList}
              </CompanyDocumentsCard>
            ) : (
              dropzone
            )}
          </CompanyContextViewSwitch>
        )}
        <CompanyWebsitesCard
          placement={placement}
          organizationId={organizationId}
          sources={serverSources.filter((source) => source.kind === CompanySourceKind.Url)}
          serverNow={serverNow}
        />
      </div>

      <CompanyContextSceneOverlay
        isOpen={scene.view === CompanyContextView.Scene}
        items={scene.sceneItems}
        isHoldElapsed={scene.isHoldElapsed}
        onDismiss={scene.dismissScene}
        onFilesDropped={handleFilesSelected}
      />

      <CompanyDocumentUploadDialog
        isOpen={isUploadDialogOpen}
        onOpenChange={setIsUploadDialogOpen}
        onFilesSelected={handleFilesSelected}
      />

      <ConfirmActionDialog
        isOpen={isDeleteDialogOpen}
        title={`Delete ${documentToDelete?.title ?? "this document"}?`}
        description="The document and everything read from it are removed. You can upload it again later."
        cancelLabel="Cancel"
        confirmLabel="Delete"
        busyConfirmLabel="Deleting…"
        isBusy={false}
        onCancel={() => setIsDeleteDialogOpen(false)}
        onConfirm={() => {
          if (documentToDelete === null) return;
          handleConfirmDeleteDocument(documentToDelete);
        }}
      />

      <ConfirmActionDialog
        isOpen={sourceToRemove !== null}
        title="Remove every upload?"
        description="All uploaded documents and everything read from them are removed. This can't be undone."
        cancelLabel="Cancel"
        confirmLabel="Remove all"
        busyConfirmLabel="Removing…"
        isBusy={false}
        onCancel={() => setSourceToRemove(null)}
        onConfirm={() => {
          if (sourceToRemove === null) return;
          handleConfirmRemoveSource(sourceToRemove);
        }}
      />
    </>
  );
}
