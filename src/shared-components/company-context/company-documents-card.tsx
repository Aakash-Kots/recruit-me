"use client";

import { FilePlus } from "@phosphor-icons/react";
import { AnimatePresence, motion, type Transition } from "motion/react";
import type { ReactNode } from "react";
import { useFileDropTarget } from "@/hooks/use-file-drop-target";
import {
  COMPANY_DOCUMENT_LIMITS_LABEL,
  COMPANY_DOCUMENT_MAX_FILES_PER_DROP,
} from "@/lib/constants/company-context";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyDocumentsCardProps =
  | {
      isDropTarget: true;
      onFilesDropped: (files: File[]) => void;
      header: ReactNode;
      children: ReactNode;
    }
  | {
      isDropTarget: false;
      header: ReactNode;
      children: ReactNode;
    };

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const OVERLAY_TRANSITION: Transition = { duration: 0.15, ease: "easeOut" };

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function DropToAddOverlay() {
  return (
    <motion.div
      aria-hidden
      className="border-primary bg-background/85 pointer-events-none absolute inset-2 z-10 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={OVERLAY_TRANSITION}
    >
      <FilePlus className="text-primary size-8" />
      <p className="text-sm font-semibold">Drop to add</p>
      <p className="text-muted-foreground text-xs">{COMPANY_DOCUMENT_LIMITS_LABEL}</p>
    </motion.div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The single card company documents live in; while listed, files dragged over it can be dropped straight in. */
export function CompanyDocumentsCard(props: CompanyDocumentsCardProps) {
  const { isDraggingOver, dropTargetHandlers } = useFileDropTarget({
    onFilesDropped: props.isDropTarget ? props.onFilesDropped : () => undefined,
    maxFiles: COMPANY_DOCUMENT_MAX_FILES_PER_DROP,
  });

  return (
    <div
      className="border-border bg-background relative overflow-hidden rounded-lg border"
      {...(props.isDropTarget ? dropTargetHandlers : {})}
    >
      {props.header}
      {props.children}
      <AnimatePresence>
        {props.isDropTarget && isDraggingOver ? <DropToAddOverlay /> : null}
      </AnimatePresence>
    </div>
  );
}
