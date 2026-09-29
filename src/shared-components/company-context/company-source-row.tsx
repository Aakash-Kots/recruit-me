"use client";

import {
  ArrowsClockwise,
  CaretRight,
  CircleNotch,
  FolderSimple,
  Globe,
  type Icon,
  PlugsConnected,
  Trash,
  WarningCircle,
} from "@phosphor-icons/react";
import { useState } from "react";
import {
  COMPANY_SOURCE_RESYNC_INTERVAL_MS,
  COMPANY_SOURCE_STATUS_LABELS,
} from "@/lib/constants/company-context";
import {
  CompanyDocumentItemOrigin,
  CompanyDocumentListMode,
  CompanySourceKind,
  CompanySourceStatus,
  UrlSourceMode,
} from "@/lib/enums/company-context";
import { cn } from "@/lib/helpers/common/cn";
import { formatTimeDistance } from "@/lib/helpers/common/format-time-distance";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildCompanyDocumentItems } from "@/lib/helpers/company-context/build-company-document-items";
import type { CompanySourceConfig } from "@/lib/schemas";
import type { CompanyDocumentServerItem, CompanySourceSummary } from "@/lib/types/company-context";
import { Badge } from "@/shadcn-components/badge";
import { Button } from "@/shadcn-components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";
import { CompanyDocumentList } from "@/shared-components/company-context/company-document-list";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanySourceRowProps = {
  source: CompanySourceSummary;
  /** The server's clock at render, so "Synced 3 hours ago" reads the same on both sides. */
  serverNow: Date;
  onSyncNow: () => void;
  onRemove: () => void;
};

type CompanySourceDescription = {
  label: string;
  /** Null when the kind has no scope worth showing. */
  scopeLabel: string | null;
  documentNoun: string;
};

type SourceStatusProps = {
  source: CompanySourceSummary;
  serverNow: Date;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SOURCE_KIND_ICONS: Readonly<Record<CompanySourceKind, Icon>> = {
  [CompanySourceKind.Upload]: FolderSimple,
  [CompanySourceKind.Url]: Globe,
};

const FAILED_SOURCE_STATUSES: readonly CompanySourceStatus[] = [
  CompanySourceStatus.Error,
  CompanySourceStatus.ReauthRequired,
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

// An optimistic row still holds the URL as typed, which may not parse yet.
function describeCompanySource(config: CompanySourceConfig): CompanySourceDescription {
  switch (config.kind) {
    case CompanySourceKind.Upload:
      return { label: "Uploads", scopeLabel: null, documentNoun: "document" };
    case CompanySourceKind.Url: {
      const parsedUrl = URL.canParse(config.url) ? new URL(config.url) : null;
      const label =
        parsedUrl === null
          ? config.url
          : `${parsedUrl.hostname}${parsedUrl.pathname === "/" ? "" : parsedUrl.pathname}`;
      const scopeLabel =
        config.mode === UrlSourceMode.Page
          ? "Page"
          : `${config.includePathPrefix === null ? "Site" : `Under ${config.includePathPrefix}`} · up to ${config.maxPages} pages`;
      return { label, scopeLabel, documentNoun: "page" };
    }
  }
}

function formatSourceStatus({ source, serverNow }: SourceStatusProps): string {
  if (source.status !== CompanySourceStatus.Idle || source.lastSyncedAt === null) {
    return COMPANY_SOURCE_STATUS_LABELS[source.status];
  }
  return `Synced ${formatTimeDistance({ from: source.lastSyncedAt, to: serverNow })} ago`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SourceStatus({ source, serverNow }: SourceStatusProps) {
  const isFailed = FAILED_SOURCE_STATUSES.includes(source.status);

  return (
    <span
      className={cn(
        "hidden w-36 shrink-0 items-center gap-1.5 text-xs sm:flex",
        isFailed ? "text-status-red" : "text-muted-foreground",
      )}
    >
      {source.status === CompanySourceStatus.Syncing ? (
        <CircleNotch aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
      ) : null}
      {isFailed ? <WarningCircle aria-hidden weight="fill" className="size-4" /> : null}
      <span className="truncate">{formatSourceStatus({ source, serverNow })}</span>
    </span>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Sync now and Remove appear exactly when the engine would schedule the kind, so an
// upload source never offers them. Expanding lists its documents, read-only.
/** One company context source: what it reads, how its last sync went, and ways to re-run or remove it. */
export function CompanySourceRow({
  source,
  serverNow,
  onSyncNow,
  onRemove,
}: CompanySourceRowProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const { label, scopeLabel, documentNoun } = describeCompanySource(source.config);
  const KindIcon = SOURCE_KIND_ICONS[source.kind];
  const isSyncable = COMPANY_SOURCE_RESYNC_INTERVAL_MS[source.kind] !== null;
  const hasDocuments = source.documents.length > 0;
  const documentItems = buildCompanyDocumentItems({
    documents: source.documents,
    pendingUploads: [],
  }).flatMap((item): CompanyDocumentServerItem[] =>
    item.origin === CompanyDocumentItemOrigin.Server ? [item] : [],
  );

  return (
    <Collapsible open={isExpanded && hasDocuments} onOpenChange={setIsExpanded}>
      <div className="flex items-center gap-3 px-4 py-3">
        <CollapsibleTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="text-muted-foreground cursor-pointer disabled:cursor-default"
            aria-label={isExpanded ? `Hide pages of ${label}` : `Show pages of ${label}`}
            disabled={!hasDocuments}
          >
            <CaretRight
              aria-hidden
              className={cn("transition-transform", isExpanded && hasDocuments && "rotate-90")}
            />
          </Button>
        </CollapsibleTrigger>
        <span className="bg-muted text-muted-foreground flex size-9 shrink-0 items-center justify-center rounded-md">
          <KindIcon aria-hidden weight="duotone" className="size-5" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-medium">{label}</span>
            {scopeLabel === null ? null : (
              <Badge variant="outline" className="shrink-0">
                {scopeLabel}
              </Badge>
            )}
          </span>
          {source.lastSyncError === null ? (
            <span className="text-muted-foreground truncate text-xs">
              {pluralize(source.documents.length, documentNoun)}
            </span>
          ) : (
            <span className="text-status-red truncate text-xs">{source.lastSyncError}</span>
          )}
        </div>
        <SourceStatus source={source} serverNow={serverNow} />
        {isSyncable ? (
          <div className="flex shrink-0 items-center gap-1">
            {source.status === CompanySourceStatus.ReauthRequired ? (
              <Button type="button" variant="outline" size="sm" disabled>
                <PlugsConnected aria-hidden />
                Reconnect
              </Button>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground cursor-pointer"
                aria-label={`Sync ${label} now`}
                onClick={onSyncNow}
              >
                <ArrowsClockwise />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-destructive cursor-pointer"
              aria-label={`Remove ${label}`}
              onClick={onRemove}
            >
              <Trash />
            </Button>
          </div>
        ) : null}
      </div>
      <CollapsibleContent className="border-border border-t">
        <CompanyDocumentList
          mode={CompanyDocumentListMode.ReadOnly}
          items={documentItems}
          shouldReveal={false}
        />
      </CollapsibleContent>
    </Collapsible>
  );
}
