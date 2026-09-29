"use client";

import { Globe } from "@phosphor-icons/react";
import { useState } from "react";
import {
  addCompanyUrlSourceAction,
  deleteCompanySourceAction,
  syncCompanySourceNowAction,
} from "@/app/org/[orgSlug]/actions";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import {
  URL_SOURCE_DEFAULT_MAX_DEPTH,
  URL_SOURCE_DEFAULT_MAX_PAGES,
} from "@/lib/constants/company-context";
import {
  CompanyContextEditorPlacement,
  CompanySourceKind,
  CompanySourceStatus,
  UrlSourceMode,
} from "@/lib/enums/company-context";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import type { CreateUrlCompanySourceInput } from "@/lib/schemas";
import type { CompanySourceSummary } from "@/lib/types/company-context";
import { Button } from "@/shadcn-components/button";
import { AddUrlSourceDialog } from "@/shared-components/company-context/add-url-source-dialog";
import { CompanySourceRow } from "@/shared-components/company-context/company-source-row";
import { ConfirmActionDialog } from "@/shared-components/confirm-action-dialog";
import { ListBox, ListBoxHeader, ListBoxRows } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyWebsitesCardProps = {
  placement: CompanyContextEditorPlacement;
  organizationId: string;
  /** The workspace's URL sources, oldest first. */
  sources: CompanySourceSummary[];
  serverNow: Date;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// Stands in until the refreshed props bring the real row; the server normalizes the URL.
function toPendingUrlSource(input: CreateUrlCompanySourceInput): CompanySourceSummary {
  const isPage = input.mode === UrlSourceMode.Page;
  return {
    id: `pending-${crypto.randomUUID()}`,
    kind: CompanySourceKind.Url,
    status: CompanySourceStatus.Syncing,
    config: {
      kind: CompanySourceKind.Url,
      url: input.url,
      mode: input.mode,
      maxDepth: isPage ? 0 : (input.maxDepth ?? URL_SOURCE_DEFAULT_MAX_DEPTH),
      maxPages: isPage ? 1 : (input.maxPages ?? URL_SOURCE_DEFAULT_MAX_PAGES),
      includePathPrefix: null,
      documentType: input.documentType,
    },
    lastSyncedAt: null,
    lastSyncError: null,
    nextSyncAt: null,
    documents: [],
  };
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Adding, syncing and removing are optimistic; the pages a sync finds arrive with
// the editor's polling refreshes, never optimistically.
/** The websites a workspace reads company context from, each re-read on a schedule. */
export function CompanyWebsitesCard({
  placement,
  organizationId,
  sources: serverSources,
  serverNow,
}: CompanyWebsitesCardProps) {
  const { state: sources, commit } = useOptimisticAction(serverSources);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [sourceToRemove, setSourceToRemove] = useState<CompanySourceSummary | null>(null);

  function handleAddSource(input: CreateUrlCompanySourceInput) {
    setIsAddDialogOpen(false);
    commit({
      apply: (current) => [...current, toPendingUrlSource(input)],
      action: () => addCompanyUrlSourceAction(input),
    });
  }

  function handleSyncNow(target: CompanySourceSummary) {
    commit({
      apply: (current) =>
        current.map((source) =>
          source.id === target.id
            ? { ...source, status: CompanySourceStatus.Syncing, lastSyncError: null }
            : source,
        ),
      action: () => syncCompanySourceNowAction({ organizationId, sourceId: target.id }),
    });
  }

  function handleConfirmRemove(target: CompanySourceSummary) {
    setSourceToRemove(null);
    commit({
      apply: (current) => current.filter((source) => source.id !== target.id),
      action: () => deleteCompanySourceAction({ organizationId, sourceId: target.id }),
    });
  }

  return (
    <>
      <ListBox>
        <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
          <div className="flex min-w-0 items-center gap-2 py-1.5">
            <h2 className="text-sm font-semibold">Websites</h2>
            {sources.length === 0 ? null : (
              <span className="bg-muted min-w-5 rounded-full px-1.5 text-center text-xs font-medium">
                {sources.length}
              </span>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="cursor-pointer"
            onClick={() => setIsAddDialogOpen(true)}
          >
            <Globe aria-hidden />
            Add URL
          </Button>
        </ListBoxHeader>
        {sources.length === 0 ? (
          <p className="text-muted-foreground px-4 py-6 text-center text-sm">
            {placement === CompanyContextEditorPlacement.Onboarding
              ? "Paste your website or engineering blog"
              : "Add your website, engineering blog or public docs. Each is re-read daily."}
          </p>
        ) : (
          <ListBoxRows>
            {sources.map((source) => (
              <CompanySourceRow
                key={source.id}
                source={source}
                serverNow={serverNow}
                onSyncNow={() => handleSyncNow(source)}
                onRemove={() => setSourceToRemove(source)}
              />
            ))}
          </ListBoxRows>
        )}
      </ListBox>

      <AddUrlSourceDialog
        isOpen={isAddDialogOpen}
        onOpenChange={setIsAddDialogOpen}
        placement={placement}
        organizationId={organizationId}
        onSubmit={handleAddSource}
      />

      <ConfirmActionDialog
        isOpen={sourceToRemove !== null}
        title="Remove this website?"
        description="Its pages and everything read from them are removed. You can add it again later."
        cancelLabel="Cancel"
        confirmLabel="Remove"
        busyConfirmLabel="Removing…"
        isBusy={false}
        onCancel={() => setSourceToRemove(null)}
        onConfirm={() => {
          if (sourceToRemove === null) return;
          handleConfirmRemove(sourceToRemove);
        }}
      />
    </>
  );
}
