"use client";

import { CloudArrowUp, WarningCircle } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion, type Transition, type Variants } from "motion/react";
import {
  COMPANY_CONTEXT_SCENE_MAX_SHEETS,
  COMPANY_DOCUMENT_READ_STAGES,
} from "@/lib/constants/company-context";
import { REDUCED_MOTION_TRANSITION } from "@/lib/constants/motion";
import { CompanyDocumentStage } from "@/lib/enums/company-context";
import { cn } from "@/lib/helpers/common/cn";
import { resolveCompanyDocumentItemTitle } from "@/lib/helpers/company-context/resolve-company-document-item-title";
import type { CompanyDocumentItem } from "@/lib/types/company-context";
import { CompanyDocumentCheckMark } from "@/shared-components/company-context/company-document-check-mark";
import { CompanyDocumentFormatIcon } from "@/shared-components/company-context/company-document-format-icon";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

enum SheetPose {
  Exit = "exit",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyContextSceneSheetStackProps = {
  /** Rows still in flight, the one in focus first. */
  liveItems: CompanyDocumentItem[];
  /** Every row's stage, so a sheet leaving the stack knows whether to fly to the shelf or fall. */
  stageByKey: ReadonlyMap<string, CompanyDocumentStage>;
  /** Null while anything is live; otherwise whether at least one document made it. */
  finish: SceneFinish | null;
};

type SceneFinish = {
  hasReadyDocuments: boolean;
};

type PaperSheetProps = {
  item: CompanyDocumentItem;
  depth: number;
};

type SheetBodyProps = {
  item: CompanyDocumentItem;
  isTop: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DEPTH_ROTATIONS: readonly number[] = [0, -5, 4, -2];

const SHEET_TRANSITION: Transition = { type: "spring", bounce: 0.2, duration: 0.55 };

const SCAN_TRANSITION: Transition = { duration: 1.6, ease: "linear", repeat: Infinity };

const BAR_DRAW_TRANSITION: Transition = { duration: 0.35, ease: "easeOut" };

const BAR_STAGGER_SECONDS = 0.12;

const INDETERMINATE_TRANSITION: Transition = { duration: 1.1, ease: "easeInOut", repeat: Infinity };

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ScanBeam() {
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none absolute inset-x-0 h-12"
      initial={{ top: "-25%" }}
      animate={{ top: "100%" }}
      transition={SCAN_TRANSITION}
    >
      <span className="via-primary/20 block h-full bg-linear-to-b from-transparent to-transparent" />
      <span className="bg-primary/70 absolute inset-x-0 bottom-1/2 h-px" />
    </motion.span>
  );
}

// The top sheet carries the beat: an upload arrow, a pulse while queued, a scan while read.
function SheetBody({ item, isTop }: SheetBodyProps) {
  const prefersReducedMotion = useReducedMotion();
  const isReading = isTop && item.stage === CompanyDocumentStage.Reading;
  const isUploading = isTop && item.stage === CompanyDocumentStage.Uploading;
  const isQueued = item.stage === CompanyDocumentStage.Queued;

  return (
    <>
      <div className="flex items-center gap-1.5">
        <CompanyDocumentFormatIcon format={item.format} className="text-primary size-4 shrink-0" />
        <span className="text-muted-foreground truncate text-[10px] font-medium">
          {resolveCompanyDocumentItemTitle(item)}
        </span>
      </div>
      <div
        className={cn(
          "flex flex-col gap-2 pt-1",
          isQueued && "animate-pulse motion-reduce:animate-none",
          isUploading && "opacity-40",
        )}
      >
        {["w-full", "w-11/12", "w-full", "w-2/3", "w-10/12", "w-full", "w-1/2"].map((widthClass, index) => (
          <motion.span
            // Remounts per focused item so the bars write themselves in again.
            key={isReading ? `${item.key}-${index}` : index}
            className={cn("bg-muted-foreground/15 h-1.5 origin-left rounded-full", widthClass)}
            initial={isReading && !prefersReducedMotion ? { scaleX: 0 } : false}
            animate={{ scaleX: 1 }}
            transition={{ ...BAR_DRAW_TRANSITION, delay: index * BAR_STAGGER_SECONDS }}
          />
        ))}
      </div>
      {isUploading ? (
        <>
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="bg-accent text-primary flex size-9 items-center justify-center rounded-full">
              <CloudArrowUp aria-hidden className="size-5" />
            </span>
          </span>
          <span className="bg-muted absolute inset-x-3 bottom-3 h-1 overflow-hidden rounded-full">
            {prefersReducedMotion ? null : (
              <motion.span
                className="bg-primary absolute inset-y-0 w-1/3 rounded-full"
                initial={{ left: "-33%" }}
                animate={{ left: "100%" }}
                transition={INDETERMINATE_TRANSITION}
              />
            )}
          </span>
        </>
      ) : null}
      {isReading && !prefersReducedMotion ? <ScanBeam /> : null}
    </>
  );
}

function PaperSheet({ item, depth }: PaperSheetProps) {
  const prefersReducedMotion = useReducedMotion();
  const variants: Variants = {
    [SheetPose.Exit]: (stageByKey: ReadonlyMap<string, CompanyDocumentStage>) =>
      COMPANY_DOCUMENT_READ_STAGES.some((stage) => stageByKey.get(item.key) === stage)
        ? { x: 96, y: -12, rotate: 6, scale: 0.6, opacity: 0 }
        : { y: 56, rotate: -10, opacity: 0 },
  };

  return (
    <motion.div
      layout="position"
      variants={variants}
      className="border-border bg-background relative col-start-1 row-start-1 flex aspect-[3/4] w-40 origin-bottom flex-col gap-2 overflow-hidden rounded-lg border p-3 shadow-md"
      style={{ zIndex: COMPANY_CONTEXT_SCENE_MAX_SHEETS - depth }}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 28, rotate: 0 }}
      animate={{
        opacity: 1,
        rotate: DEPTH_ROTATIONS[depth] ?? 0,
        y: depth * 6,
        scale: 1 - depth * 0.04,
      }}
      exit={prefersReducedMotion ? undefined : SheetPose.Exit}
      transition={prefersReducedMotion ? REDUCED_MOTION_TRANSITION : SHEET_TRANSITION}
    >
      <SheetBody item={item} isTop={depth === 0} />
    </motion.div>
  );
}

function FinishMark({ hasReadyDocuments }: SceneFinish) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.span
      className={cn(
        "col-start-1 row-start-1 flex size-20 items-center justify-center rounded-full",
        hasReadyDocuments ? "bg-accent text-primary" : "bg-status-red-muted text-status-red",
      )}
      initial={prefersReducedMotion ? false : { scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={prefersReducedMotion ? REDUCED_MOTION_TRANSITION : SHEET_TRANSITION}
    >
      {hasReadyDocuments ? (
        <CompanyDocumentCheckMark shouldDraw className="size-10" />
      ) : (
        <WarningCircle aria-hidden weight="fill" className="size-10" />
      )}
    </motion.span>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A fanned stack of paper sheets for the documents still being uploaded or read, the focused one on top. */
export function CompanyContextSceneSheetStack({
  liveItems,
  stageByKey,
  finish,
}: CompanyContextSceneSheetStackProps) {
  const visibleItems = liveItems.slice(0, COMPANY_CONTEXT_SCENE_MAX_SHEETS);
  const hiddenCount = liveItems.length - visibleItems.length;

  return (
    <div aria-hidden className="relative grid h-full place-items-center">
      <AnimatePresence custom={stageByKey}>
        {visibleItems.map((item, depth) => (
          <PaperSheet key={item.key} item={item} depth={depth} />
        ))}
      </AnimatePresence>
      {finish === null ? null : <FinishMark hasReadyDocuments={finish.hasReadyDocuments} />}
      {hiddenCount > 0 ? (
        <span className="bg-background border-border text-muted-foreground absolute right-4 bottom-4 rounded-full border px-2 py-0.5 text-xs font-medium tabular-nums shadow-sm">
          +{hiddenCount}
        </span>
      ) : null}
    </div>
  );
}
