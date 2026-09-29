"use client";

import { motion, useReducedMotion, type Transition } from "motion/react";
import { useEffect, useState } from "react";
import { useFileDropTarget } from "@/hooks/use-file-drop-target";
import {
  COMPANY_CONTEXT_SCENE_FOCUS_MS,
  COMPANY_DOCUMENT_LIVE_STAGES,
  COMPANY_DOCUMENT_MAX_FILES_PER_DROP,
  COMPANY_DOCUMENT_SETTLED_STAGES,
} from "@/lib/constants/company-context";
import { REDUCED_MOTION_TRANSITION } from "@/lib/constants/motion";
import { cn } from "@/lib/helpers/common/cn";
import { summarizeCompanyContextScene } from "@/lib/helpers/company-context/summarize-company-context-scene";
import type {
  CompanyContextSceneProgress,
  CompanyDocumentItem,
} from "@/lib/types/company-context";
import { Button } from "@/shadcn-components/button";
import { NumberTicker } from "@/shadcn-components/number-ticker";
import { AnimatedStatusLine } from "@/shared-components/animated-status-line";
import { CompanyContextSceneSheetStack } from "@/shared-components/company-context/company-context-scene-sheet-stack";
import { CompanyContextSceneShelf } from "@/shared-components/company-context/company-context-scene-shelf";
import { Rise } from "@/shared-components/rise";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyContextProcessingSceneProps = {
  /** The batch's rows; the scene ends when the caller stops rendering it. */
  items: CompanyDocumentItem[];
  /** Past the minimum hold, a way out appears for a scene stuck on a stranded row. */
  isHoldElapsed: boolean;
  onDismiss: () => void;
  onFilesDropped: (files: File[]) => void;
};

type SceneProgressProps = {
  progress: CompanyContextSceneProgress;
  isHoldElapsed: boolean;
  onDismiss: () => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Frame, then sheets, then the shelf they land on, then the words; whole by ~0.6s.
const BUILD_AT = {
  card: 0.08,
  stack: 0.18,
  shelf: 0.35,
  status: 0.5,
  progress: 0.55,
};

const FRAME_TRANSITION: Transition = { duration: 0.3, ease: "easeOut" };

const PROGRESS_TRANSITION: Transition = { type: "spring", bounce: 0, duration: 0.6 };

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SceneProgress({ progress, isHoldElapsed, onDismiss }: SceneProgressProps) {
  const prefersReducedMotion = useReducedMotion();
  const { totalCount, readyCount, failedCount, settledCount } = progress;

  return (
    <div className="flex w-full items-center gap-3">
      <p className="text-muted-foreground shrink-0 text-sm">
        <NumberTicker value={readyCount} className="text-foreground font-medium" /> of{" "}
        {totalCount} ready
        {failedCount > 0 ? <span className="text-status-red"> · {failedCount} couldn&apos;t be added</span> : null}
      </p>
      <div
        role="progressbar"
        aria-label="Documents finished"
        aria-valuemin={0}
        aria-valuemax={totalCount}
        aria-valuenow={settledCount}
        className="bg-muted h-1.5 min-w-16 flex-1 overflow-hidden rounded-full"
      >
        <motion.div
          className="bg-primary h-full origin-left rounded-full"
          initial={prefersReducedMotion ? false : { scaleX: 0 }}
          animate={{ scaleX: totalCount === 0 ? 0 : settledCount / totalCount }}
          transition={prefersReducedMotion ? REDUCED_MOTION_TRANSITION : PROGRESS_TRANSITION}
        />
      </div>
      {isHoldElapsed ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="shrink-0 cursor-pointer"
          onClick={onDismiss}
        >
          View documents
        </Button>
      ) : null}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A miniature reading room: sheets are scanned one by one and land on a shelf as each document finishes. */
export function CompanyContextProcessingScene({
  items,
  isHoldElapsed,
  onDismiss,
  onFilesDropped,
}: CompanyContextProcessingSceneProps) {
  const prefersReducedMotion = useReducedMotion();
  const [focusIndex, setFocusIndex] = useState(0);
  const { isDraggingOver, dropTargetHandlers } = useFileDropTarget({
    onFilesDropped,
    maxFiles: COMPANY_DOCUMENT_MAX_FILES_PER_DROP,
  });

  const progress = summarizeCompanyContextScene({ items, focusIndex });
  const { focusItem } = progress;
  const liveItems = items.filter((item) => COMPANY_DOCUMENT_LIVE_STAGES.includes(item.stage));
  const stackItems =
    focusItem === null
      ? liveItems
      : [focusItem, ...liveItems.filter((item) => item.key !== focusItem.key)];
  const settledItems = items.filter((item) => COMPANY_DOCUMENT_SETTLED_STAGES.includes(item.stage));
  const hasSeveralLive = liveItems.length > 1;

  // The external system is the timer; one live row has nothing to cycle through.
  useEffect(() => {
    if (!hasSeveralLive) return;
    const intervalId = window.setInterval(
      () => setFocusIndex((index) => index + 1),
      COMPANY_CONTEXT_SCENE_FOCUS_MS,
    );
    return () => window.clearInterval(intervalId);
  }, [hasSeveralLive]);

  return (
    <div className="flex w-full flex-col items-center gap-4">
      <motion.div
        {...dropTargetHandlers}
        className={cn(
          "bg-sidebar border-border w-full rounded-2xl border p-1.5 shadow-sm transition-shadow",
          isDraggingOver && "ring-primary/40 ring-4",
        )}
        initial={prefersReducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={FRAME_TRANSITION}
      >
        <motion.div
          className="border-border bg-background grid aspect-[4/3] overflow-hidden rounded-xl border sm:aspect-[16/9] sm:grid-cols-[1.25fr_1fr]"
          initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ ...FRAME_TRANSITION, delay: BUILD_AT.card }}
        >
          <Rise at={BUILD_AT.stack} className="h-full min-h-0">
            <CompanyContextSceneSheetStack
              liveItems={stackItems}
              stageByKey={new Map(items.map((item) => [item.key, item.stage]))}
              finish={
                liveItems.length === 0 ? { hasReadyDocuments: progress.readyCount > 0 } : null
              }
            />
          </Rise>
          <Rise at={BUILD_AT.shelf} fromLeft className="hidden h-full min-h-0 sm:block">
            <CompanyContextSceneShelf settledItems={settledItems} totalCount={progress.totalCount} />
          </Rise>
        </motion.div>
      </motion.div>
      <Rise at={BUILD_AT.status}>
        <AnimatedStatusLine label={progress.statusLabel} />
      </Rise>
      <Rise at={BUILD_AT.progress} className="w-full max-w-md">
        <SceneProgress progress={progress} isHoldElapsed={isHoldElapsed} onDismiss={onDismiss} />
      </Rise>
    </div>
  );
}
