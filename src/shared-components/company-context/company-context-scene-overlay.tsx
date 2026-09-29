"use client";

import { X } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import { REDUCED_MOTION_TRANSITION } from "@/lib/constants/motion";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import type { CompanyDocumentItem } from "@/lib/types/company-context";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shadcn-components/dialog";
import { CompanyContextProcessingScene } from "@/shared-components/company-context/company-context-processing-scene";
import { GlassIconButton } from "@/shared-components/glass-icon-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyContextSceneOverlayProps = {
  isOpen: boolean;
  /** The batch's rows; kept by the caller after the scene ends so the fade-out stays whole. */
  items: CompanyDocumentItem[];
  /** Before the minimum hold ends the overlay can't be escaped or closed, so the scene always lands. */
  isHoldElapsed: boolean;
  onDismiss: () => void;
  onFilesDropped: (files: File[]) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CLOSE_BUTTON_TRANSITION: Transition = { duration: 0.25, ease: "easeOut" };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The document-processing scene, full screen and focused while a first batch of documents is read. */
export function CompanyContextSceneOverlay({
  isOpen,
  items,
  isHoldElapsed,
  onDismiss,
  onFilesDropped,
}: CompanyContextSceneOverlayProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(nextIsOpen) => {
        if (!nextIsOpen) onDismiss();
      }}
    >
      <DialogContent
        showCloseButton={false}
        onEscapeKeyDown={(event) => {
          if (!isHoldElapsed) event.preventDefault();
        }}
        onInteractOutside={(event) => event.preventDefault()}
        className="bg-background/85 top-0 left-0 flex h-dvh w-full max-w-none translate-x-0 translate-y-0 flex-col items-center justify-center gap-8 overflow-y-auto rounded-none border-0 p-6 shadow-none backdrop-blur-xl sm:max-w-none"
      >
        <AnimatePresence>
          {isHoldElapsed ? (
            <motion.div
              className="absolute top-4 right-4"
              initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0 }}
              transition={prefersReducedMotion ? REDUCED_MOTION_TRANSITION : CLOSE_BUTTON_TRANSITION}
            >
              <GlassIconButton
                variant={GlassIconButtonVariant.Secondary}
                label="Close"
                onClick={onDismiss}
              >
                <X aria-hidden />
              </GlassIconButton>
            </motion.div>
          ) : null}
        </AnimatePresence>
        <div className="flex flex-col items-center gap-2 text-center">
          <DialogTitle className="text-2xl font-semibold tracking-tight text-balance">
            Reading your documents
          </DialogTitle>
          <DialogDescription className="text-muted-foreground max-w-md text-sm text-pretty">
            Each one is read for how your team works, then added to your library.
          </DialogDescription>
        </div>
        <div className="w-full max-w-3xl">
          <CompanyContextProcessingScene
            items={items}
            onFilesDropped={onFilesDropped}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
