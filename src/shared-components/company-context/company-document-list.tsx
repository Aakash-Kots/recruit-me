"use client";

import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import { useState } from "react";
import {
  CompanyDocumentItemOrigin,
  type CompanyDocumentType,
} from "@/lib/enums/company-context";
import type {
  CompanyDocumentBrowserItem,
  CompanyDocumentItem,
  CompanyDocumentServerItem,
} from "@/lib/types/company-context";
import { CompanyDocumentRow } from "@/shared-components/company-context/company-document-row";
import { ListBoxRows } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyDocumentTypeChange = {
  item: CompanyDocumentServerItem;
  documentType: CompanyDocumentType;
};

type CompanyDocumentListProps = {
  items: CompanyDocumentItem[];
  /** Stagger the rows in on mount, for when the list takes over from the processing scene. */
  shouldReveal: boolean;
  onTypeChange: (change: CompanyDocumentTypeChange) => void;
  onDelete: (item: CompanyDocumentServerItem) => void;
  onDismiss: (item: CompanyDocumentBrowserItem) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROW_HEIGHT_TRANSITION: Transition = { type: "spring", bounce: 0, duration: 0.35 };

const REVEAL_STAGGER_SECONDS = 0.05;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rows present when a revealing list mounts rise in one by one; every later row
// unfolds from nothing at its place, and removed rows fold away.
/** The company documents, each row animating in and out as uploads land and deletions go through. */
export function CompanyDocumentList({
  items,
  shouldReveal,
  onTypeChange,
  onDelete,
  onDismiss,
}: CompanyDocumentListProps) {
  const prefersReducedMotion = useReducedMotion();
  const [revealedKeys] = useState<readonly string[]>(() =>
    shouldReveal && !prefersReducedMotion ? items.map((item) => item.key) : [],
  );

  return (
    <ListBoxRows>
      <AnimatePresence initial={revealedKeys.length > 0}>
        {items.map((item) => {
          const revealIndex = revealedKeys.indexOf(item.key);
          return (
            <motion.div
              key={item.key}
              className="overflow-hidden"
              initial={
                prefersReducedMotion
                  ? false
                  : revealIndex === -1
                    ? { height: 0, opacity: 0 }
                    : { opacity: 0, y: 8 }
              }
              animate={{ height: "auto", opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { height: 0, opacity: 0 }}
              transition={{
                ...ROW_HEIGHT_TRANSITION,
                delay: revealIndex === -1 ? 0 : revealIndex * REVEAL_STAGGER_SECONDS,
              }}
            >
              {item.origin === CompanyDocumentItemOrigin.Server ? (
                <CompanyDocumentRow
                  origin={CompanyDocumentItemOrigin.Server}
                  item={item}
                  onTypeChange={(documentType) => onTypeChange({ item, documentType })}
                  onDelete={() => onDelete(item)}
                />
              ) : (
                <CompanyDocumentRow
                  origin={CompanyDocumentItemOrigin.Browser}
                  item={item}
                  onDismiss={() => onDismiss(item)}
                />
              )}
            </motion.div>
          );
        })}
      </AnimatePresence>
    </ListBoxRows>
  );
}
