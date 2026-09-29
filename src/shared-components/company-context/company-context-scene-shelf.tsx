"use client";

import { WarningCircle } from "@phosphor-icons/react";
import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import { COMPANY_CONTEXT_SCENE_MAX_SHELF_ROWS } from "@/lib/constants/company-context";
import { REDUCED_MOTION_TRANSITION } from "@/lib/constants/motion";
import { CompanyDocumentStage } from "@/lib/enums/company-context";
import { resolveCompanyDocumentItemTitle } from "@/lib/helpers/company-context/resolve-company-document-item-title";
import type { CompanyDocumentItem } from "@/lib/types/company-context";
import { CompanyDocumentCheckMark } from "@/shared-components/company-context/company-document-check-mark";
import { CompanyDocumentFormatIcon } from "@/shared-components/company-context/company-document-format-icon";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyContextSceneShelfProps = {
  /** Rows that are done, ready or not. */
  settledItems: CompanyDocumentItem[];
  /** How many rows the batch holds, so empty slots stand in for the rest. */
  totalCount: number;
};

type ShelfRowProps = {
  item: CompanyDocumentItem;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SHELF_ROW_TRANSITION: Transition = { type: "spring", bounce: 0.25, duration: 0.5 };

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Rows arrive from the left, as if handed over from the sheet stack.
function ShelfRow({ item }: ShelfRowProps) {
  const prefersReducedMotion = useReducedMotion();
  const isReady = item.stage === CompanyDocumentStage.Ready;

  return (
    <motion.li
      layout="position"
      className="flex items-center gap-2 px-2.5 py-1.5"
      initial={prefersReducedMotion ? false : { opacity: 0, x: -28, scale: 0.96 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={prefersReducedMotion ? undefined : { opacity: 0 }}
      transition={prefersReducedMotion ? REDUCED_MOTION_TRANSITION : SHELF_ROW_TRANSITION}
    >
      <span className="bg-muted text-muted-foreground flex size-6 shrink-0 items-center justify-center rounded">
        <CompanyDocumentFormatIcon format={item.format} className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1 truncate text-xs font-medium">
        {resolveCompanyDocumentItemTitle(item)}
      </span>
      {isReady ? (
        <CompanyDocumentCheckMark shouldDraw className="text-status-green size-3.5 shrink-0" />
      ) : (
        <WarningCircle weight="fill" className="text-status-red size-3.5 shrink-0" />
      )}
    </motion.li>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A miniature documents list that fills as each document in the scene finishes. */
export function CompanyContextSceneShelf({ settledItems, totalCount }: CompanyContextSceneShelfProps) {
  const visibleItems = settledItems.slice(0, COMPANY_CONTEXT_SCENE_MAX_SHELF_ROWS);
  const overflowCount = settledItems.length - visibleItems.length;
  const emptySlotCount = Math.max(
    0,
    Math.min(totalCount, COMPANY_CONTEXT_SCENE_MAX_SHELF_ROWS) - visibleItems.length,
  );

  return (
    <div aria-hidden className="flex h-full flex-col justify-center p-4 pl-0">
      <div className="border-border bg-background overflow-hidden rounded-lg border shadow-sm">
        <div className="border-border bg-muted/50 dark:bg-card flex items-center gap-1.5 border-b px-2.5 py-1.5">
          <span className="text-xs font-semibold">Documents</span>
          <span className="bg-muted min-w-4 rounded-full px-1 text-center text-[10px] font-medium tabular-nums">
            {settledItems.length}
          </span>
        </div>
        <ul className="divide-border divide-y">
          <AnimatePresence initial={false}>
            {visibleItems.map((item) => (
              <ShelfRow key={item.key} item={item} />
            ))}
          </AnimatePresence>
          {Array.from({ length: emptySlotCount }, (_, index) => (
            <li key={index} className="flex items-center gap-2 px-2.5 py-1.5">
              <span className="border-border size-6 shrink-0 rounded border border-dashed" />
              <span className="bg-muted h-1.5 w-2/3 rounded-full" />
            </li>
          ))}
        </ul>
        {overflowCount > 0 ? (
          <div className="border-border text-muted-foreground border-t px-2.5 py-1.5 text-[10px] font-medium">
            +{overflowCount} more
          </div>
        ) : null}
      </div>
    </div>
  );
}
