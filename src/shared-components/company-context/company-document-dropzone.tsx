"use client";

import { CloudArrowUp } from "@phosphor-icons/react";
import { motion, useReducedMotion, type Transition, type Variants } from "motion/react";
import { useRef } from "react";
import { useFileDropTarget } from "@/hooks/use-file-drop-target";
import {
  COMPANY_DOCUMENT_ACCEPTED_EXTENSIONS,
  COMPANY_DOCUMENT_LIMITS_LABEL,
  COMPANY_DOCUMENT_MAX_FILES_PER_DROP,
} from "@/lib/constants/company-context";
import { REDUCED_MOTION_TRANSITION } from "@/lib/constants/motion";
import {
  CompanyDocumentDropzoneVariant,
  CompanyDocumentFileFormat,
} from "@/lib/enums/company-context";
import { cn } from "@/lib/helpers/common/cn";
import type { CompanyDocumentBrowserItem } from "@/lib/types/company-context";
import { Button } from "@/shadcn-components/button";
import { CompanyDocumentFormatIcon } from "@/shared-components/company-context/company-document-format-icon";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

enum FanPose {
  Rest = "rest",
  Spread = "spread",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyDocumentDropzoneProps =
  | {
      variant: CompanyDocumentDropzoneVariant.Hero;
      /** Receives at most `COMPANY_DOCUMENT_MAX_FILES_PER_DROP` files per drop or pick. */
      onFilesSelected: (files: File[]) => void;
      /** Files from earlier drops that never made it, listed under the drop area. */
      rejectedItems: CompanyDocumentBrowserItem[];
      onDismissRejected: () => void;
    }
  | {
      variant: CompanyDocumentDropzoneVariant.Compact;
      onFilesSelected: (files: File[]) => void;
    };

type DropzoneContentProps = {
  isDraggingOver: boolean;
};

type RejectedFilesNoteProps = {
  rejectedItems: CompanyDocumentBrowserItem[];
  onDismiss: () => void;
};

type FanTile = {
  format: CompanyDocumentFileFormat;
  restRotate: number;
  spreadRotate: number;
  restX: number;
  spreadX: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const FAN_TILES: readonly FanTile[] = [
  { format: CompanyDocumentFileFormat.Pdf, restRotate: -8, spreadRotate: -14, restX: -22, spreadX: -34 },
  { format: CompanyDocumentFileFormat.Markdown, restRotate: 8, spreadRotate: 14, restX: 22, spreadX: 34 },
  { format: CompanyDocumentFileFormat.Docx, restRotate: 0, spreadRotate: 0, restX: 0, spreadX: 0 },
];

const FAN_TRANSITION: Transition = { type: "spring", bounce: 0.35, duration: 0.5 };

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Three paper tiles that fan open when the pointer or a dragged file arrives.
function FormatFan() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div aria-hidden className="relative h-16 w-28">
      {FAN_TILES.map((tile) => {
        const variants: Variants = {
          [FanPose.Rest]: { rotate: tile.restRotate, x: tile.restX, y: 0 },
          [FanPose.Spread]: { rotate: tile.spreadRotate, x: tile.spreadX, y: -4 },
        };
        return (
          <motion.span
            key={tile.format}
            variants={variants}
            transition={prefersReducedMotion ? REDUCED_MOTION_TRANSITION : FAN_TRANSITION}
            className="border-border bg-background text-primary absolute inset-x-0 mx-auto flex h-16 w-12 origin-bottom items-center justify-center rounded-lg border shadow-sm"
          >
            <CompanyDocumentFormatIcon format={tile.format} className="size-6" />
          </motion.span>
        );
      })}
    </div>
  );
}

function HeroContent({ isDraggingOver }: DropzoneContentProps) {
  return (
    <>
      <FormatFan />
      <div className="flex flex-col gap-1">
        <p className="text-base font-semibold">
          {isDraggingOver ? "Drop to upload" : "Drop handbooks, engineering standards and roadmaps"}
        </p>
        <p className="text-muted-foreground text-sm">or choose them from your computer</p>
      </div>
      <PrimaryCtaButton type="button" size="sm" tabIndex={-1} className="cursor-pointer">
        Choose files
      </PrimaryCtaButton>
      <p className="text-muted-foreground text-xs">{COMPANY_DOCUMENT_LIMITS_LABEL}</p>
    </>
  );
}

function CompactContent({ isDraggingOver }: DropzoneContentProps) {
  return (
    <>
      <span className="bg-accent text-primary flex size-10 items-center justify-center rounded-full">
        <CloudArrowUp aria-hidden className="size-5" />
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">
          {isDraggingOver ? "Drop to upload" : "Drop files here or choose them"}
        </p>
        <p className="text-muted-foreground text-xs">{COMPANY_DOCUMENT_LIMITS_LABEL}</p>
      </div>
      <PrimaryCtaButton type="button" size="sm" tabIndex={-1} className="cursor-pointer">
        Choose files
      </PrimaryCtaButton>
    </>
  );
}

function RejectedFilesNote({ rejectedItems, onDismiss }: RejectedFilesNoteProps) {
  return (
    <div className="flex items-start justify-between gap-3 px-1">
      <ul className="flex min-w-0 flex-col gap-0.5 text-xs">
        {rejectedItems.map((item) => (
          <li key={item.key} className="truncate">
            <span className="font-medium">{item.filename}</span>
            <span className="text-status-red"> · {item.errorMessage}</span>
          </li>
        ))}
      </ul>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className="text-muted-foreground shrink-0 cursor-pointer"
        onClick={onDismiss}
      >
        Dismiss
      </Button>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A drop area and file picker for company documents: the page's hero before any upload, or a compact one in a dialog. */
export function CompanyDocumentDropzone(props: CompanyDocumentDropzoneProps) {
  const { onFilesSelected } = props;
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { isDraggingOver, dropTargetHandlers } = useFileDropTarget({
    onFilesDropped: onFilesSelected,
    maxFiles: COMPANY_DOCUMENT_MAX_FILES_PER_DROP,
  });
  const isHero = props.variant === CompanyDocumentDropzoneVariant.Hero;

  function handleFileInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []).slice(0, COMPANY_DOCUMENT_MAX_FILES_PER_DROP);
    // Cleared so re-picking the same file fires another change.
    event.target.value = "";
    if (files.length > 0) onFilesSelected(files);
  }

  const openFilePicker = () => fileInputRef.current?.click();

  return (
    <div className="flex flex-col gap-2">
      <motion.div
        role="button"
        tabIndex={0}
        aria-label="Upload company documents"
        initial={FanPose.Rest}
        animate={isDraggingOver ? FanPose.Spread : FanPose.Rest}
        whileHover={FanPose.Spread}
        onClick={openFilePicker}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          openFilePicker();
        }}
        {...dropTargetHandlers}
        className={cn(
          "focus-visible:ring-ring/50 flex cursor-pointer flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed text-center outline-none transition-colors focus-visible:ring-[3px]",
          isHero ? "min-h-80 px-6 py-10" : "px-6 py-8",
          isDraggingOver
            ? "border-primary bg-accent/60"
            : "border-border bg-muted/20 hover:bg-muted/40",
        )}
      >
        {isHero ? (
          <HeroContent isDraggingOver={isDraggingOver} />
        ) : (
          <CompactContent isDraggingOver={isDraggingOver} />
        )}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={COMPANY_DOCUMENT_ACCEPTED_EXTENSIONS.join(",")}
          className="hidden"
          onChange={handleFileInputChange}
          onClick={(event) => event.stopPropagation()}
        />
      </motion.div>
      {props.variant === CompanyDocumentDropzoneVariant.Hero && props.rejectedItems.length > 0 ? (
        <RejectedFilesNote rejectedItems={props.rejectedItems} onDismiss={props.onDismissRejected} />
      ) : null}
    </div>
  );
}
