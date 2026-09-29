"use client";

import { CircleNotch, CloudArrowUp, Scan, Trash, WarningCircle, X } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import { useState, type ReactNode } from "react";
import {
  COMPANY_DOCUMENT_FAILED_STAGES,
  COMPANY_DOCUMENT_LIVE_STAGES,
  COMPANY_DOCUMENT_STAGE_LABELS,
  COMPANY_DOCUMENT_TYPE_LABELS,
} from "@/lib/constants/company-context";
import {
  type CompanyDocumentFileFormat,
  CompanyDocumentItemOrigin,
  CompanyDocumentListMode,
  CompanyDocumentStage,
  CompanyDocumentType,
} from "@/lib/enums/company-context";
import { cn } from "@/lib/helpers/common/cn";
import { formatByteSize } from "@/lib/helpers/common/format-byte-size";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { toCompanyDocumentType } from "@/lib/helpers/company-context/to-company-document-type";
import type {
  CompanyDocumentBrowserItem,
  CompanyDocumentServerItem,
} from "@/lib/types/company-context";
import { Button } from "@/shadcn-components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { CompanyDocumentCheckMark } from "@/shared-components/company-context/company-document-check-mark";
import { CompanyDocumentFormatIcon } from "@/shared-components/company-context/company-document-format-icon";
import { LiveDot } from "@/shared-components/live-dot";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyDocumentRowProps =
  | {
      origin: CompanyDocumentItemOrigin.Server;
      mode: CompanyDocumentListMode.Editable;
      item: CompanyDocumentServerItem;
      onTypeChange: (documentType: CompanyDocumentType) => void;
      onDelete: () => void;
    }
  | {
      origin: CompanyDocumentItemOrigin.Server;
      mode: CompanyDocumentListMode.ReadOnly;
      item: CompanyDocumentServerItem;
    }
  | {
      origin: CompanyDocumentItemOrigin.Browser;
      item: CompanyDocumentBrowserItem;
      onDismiss: () => void;
    };

type RowLayoutProps = {
  /** The anchor a company citation links to; browser rows have no document yet. */
  anchorId: string | null;
  stage: CompanyDocumentStage;
  format: CompanyDocumentFileFormat | null;
  title: string;
  meta: ReactNode;
  controls: ReactNode;
};

type RowStageIndicatorProps = {
  stage: CompanyDocumentStage;
};

type RowStageIconProps = {
  stage: CompanyDocumentStage;
  shouldDrawCheck: boolean;
};

type RowMetaProps = {
  parts: readonly string[];
  errorMessage: string | null;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DOCUMENT_TYPES = Object.values(CompanyDocumentType);

const SHIMMER_TRANSITION: Transition = {
  duration: 1.8,
  ease: "easeInOut",
  repeat: Infinity,
  repeatDelay: 0.3,
};

const STAGE_SWAP_TRANSITION: Transition = { duration: 0.2, ease: "easeOut" };

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// A soft band sweeping across a row that is still being worked on.
function RowScanShimmer() {
  const prefersReducedMotion = useReducedMotion();
  if (prefersReducedMotion) return null;

  return (
    <motion.span
      aria-hidden
      className="via-primary/8 pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-linear-to-r from-transparent to-transparent"
      initial={{ x: "-100%" }}
      animate={{ x: "300%" }}
      transition={SHIMMER_TRANSITION}
    />
  );
}

function RowStageIcon({ stage, shouldDrawCheck }: RowStageIconProps) {
  switch (stage) {
    case CompanyDocumentStage.Uploading:
      return <CloudArrowUp aria-hidden className="text-primary size-4" />;
    case CompanyDocumentStage.Queued:
      return <LiveDot />;
    case CompanyDocumentStage.Reading:
      return <Scan aria-hidden className="text-primary size-4" />;
    case CompanyDocumentStage.Indexing:
      return (
        <CircleNotch
          aria-hidden
          className="text-muted-foreground size-4 animate-spin motion-reduce:animate-none"
        />
      );
    case CompanyDocumentStage.Ready:
      return (
        <CompanyDocumentCheckMark shouldDraw={shouldDrawCheck} className="text-status-green size-4" />
      );
    case CompanyDocumentStage.Unreadable:
    case CompanyDocumentStage.NotUploaded:
      return <WarningCircle aria-hidden weight="fill" className="text-status-red size-4" />;
  }
}

// The tick only draws when the row turned ready in front of the viewer.
function RowStageIndicator({ stage }: RowStageIndicatorProps) {
  const prefersReducedMotion = useReducedMotion();
  const [wasUnreadyAtMount] = useState(() => stage !== CompanyDocumentStage.Ready);

  return (
    <span className="hidden w-28 shrink-0 items-center gap-1.5 text-xs sm:flex">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={stage}
          className="flex items-center gap-1.5"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReducedMotion ? undefined : { opacity: 0, y: -4 }}
          transition={STAGE_SWAP_TRANSITION}
        >
          <span className="flex size-4 items-center justify-center">
            <RowStageIcon stage={stage} shouldDrawCheck={wasUnreadyAtMount} />
          </span>
          <span
            className={cn(
              COMPANY_DOCUMENT_FAILED_STAGES.includes(stage)
                ? "text-status-red"
                : "text-muted-foreground",
            )}
          >
            {COMPANY_DOCUMENT_STAGE_LABELS[stage]}
          </span>
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function RowMeta({ parts, errorMessage }: RowMetaProps) {
  if (errorMessage !== null) {
    return <span className="text-status-red truncate text-xs">{errorMessage}</span>;
  }
  if (parts.length === 0) return null;
  return <span className="text-muted-foreground truncate text-xs">{parts.join(" · ")}</span>;
}

// Browser and server rows share one grid, so a row never jumps when its file lands.
function RowLayout({ anchorId, stage, format, title, meta, controls }: RowLayoutProps) {
  const isLive = COMPANY_DOCUMENT_LIVE_STAGES.includes(stage);

  return (
    <div
      id={anchorId ?? undefined}
      className="target:bg-muted relative flex scroll-mt-24 items-center gap-3 overflow-hidden px-4 py-3"
    >
      {isLive ? <RowScanShimmer /> : null}
      <span className="bg-muted text-muted-foreground relative flex size-9 shrink-0 items-center justify-center rounded-md">
        <CompanyDocumentFormatIcon format={format} className="size-5" />
      </span>
      <div className="relative flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{title}</span>
        {meta}
      </div>
      <RowStageIndicator stage={stage} />
      <div className="relative flex shrink-0 items-center gap-1">{controls}</div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** One company document: its format, where it is in reading, and its type, editable unless a synced source owns it. */
export function CompanyDocumentRow(props: CompanyDocumentRowProps) {
  if (props.origin === CompanyDocumentItemOrigin.Browser) {
    const { item, onDismiss } = props;
    const isDismissable = item.stage === CompanyDocumentStage.NotUploaded;
    return (
      <RowLayout
        anchorId={null}
        stage={item.stage}
        format={item.format}
        title={item.filename}
        meta={<RowMeta parts={[formatByteSize(item.byteSize)]} errorMessage={item.errorMessage} />}
        controls={
          <>
            <span aria-hidden className="hidden w-40 sm:block" />
            {isDismissable ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="text-muted-foreground cursor-pointer"
                aria-label={`Dismiss ${item.filename}`}
                onClick={onDismiss}
              >
                <X />
              </Button>
            ) : (
              <span aria-hidden className="size-8" />
            )}
          </>
        }
      />
    );
  }

  const { item } = props;
  const { document } = item;
  const metaParts = [
    document.originalFilename,
    document.byteSize === null ? null : formatByteSize(document.byteSize),
    document.isTruncated ? "Truncated to fit" : null,
    item.stage === CompanyDocumentStage.Ready ? pluralize(document.chunkCount, "chunk") : null,
  ].filter((part) => part !== null);

  return (
    <RowLayout
      anchorId={`document-${document.id}`}
      stage={item.stage}
      format={item.format}
      title={document.title}
      meta={<RowMeta parts={metaParts} errorMessage={null} />}
      controls={
        props.mode === CompanyDocumentListMode.ReadOnly ? (
          <>
            <span className="text-muted-foreground hidden w-40 truncate text-xs sm:block">
              {COMPANY_DOCUMENT_TYPE_LABELS[document.documentType]}
            </span>
            <span aria-hidden className="size-8" />
          </>
        ) : (
          <>
            <Select
              value={document.documentType}
              onValueChange={(value) => props.onTypeChange(toCompanyDocumentType(value))}
            >
              <SelectTrigger
                className="w-40 cursor-pointer"
                size="sm"
                aria-label={`Type of ${document.title}`}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DOCUMENT_TYPES.map((documentType) => (
                  <SelectItem key={documentType} value={documentType} className="cursor-pointer">
                    {COMPANY_DOCUMENT_TYPE_LABELS[documentType]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground hover:text-destructive cursor-pointer"
              aria-label={`Delete ${document.title}`}
              onClick={props.onDelete}
            >
              <Trash />
            </Button>
          </>
        )
      }
    />
  );
}
