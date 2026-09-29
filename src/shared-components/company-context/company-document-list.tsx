"use client";

import { AnimatePresence, motion, useReducedMotion, type Transition } from "motion/react";
import { type ReactNode, useState } from "react";
import {
  CompanyDocumentItemOrigin,
  CompanyDocumentListMode,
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

type CompanyDocumentListProps =
  | {
      mode: CompanyDocumentListMode.Editable;
      items: CompanyDocumentItem[];
      /** Stagger the rows in on mount, for when the list takes over from the processing scene. */
      shouldReveal: boolean;
      onTypeChange: (change: CompanyDocumentTypeChange) => void;
      onDelete: (item: CompanyDocumentServerItem) => void;
      onDismiss: (item: CompanyDocumentBrowserItem) => void;
    }
  | {
      mode: CompanyDocumentListMode.ReadOnly;
      items: CompanyDocumentServerItem[];
      shouldReveal: boolean;
    };

type AnimatedListItemProps = {
  /** The row's place in the mount stagger, or -1 to unfold from nothing. */
  revealIndex: number;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROW_HEIGHT_TRANSITION: Transition = { type: "spring", bounce: 0, duration: 0.35 };

const REVEAL_STAGGER_SECONDS = 0.05;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function AnimatedListItem({ revealIndex, children }: AnimatedListItemProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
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
      {children}
    </motion.div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Rows present when a revealing list mounts rise in one by one; every later row
// unfolds from nothing at its place, and removed rows fold away.
/** The company documents, each row animating in and out as uploads land and deletions go through. */
export function CompanyDocumentList(props: CompanyDocumentListProps) {
  const prefersReducedMotion = useReducedMotion();
  const [revealedKeys] = useState<readonly string[]>(() =>
    props.shouldReveal && !prefersReducedMotion ? props.items.map((item) => item.key) : [],
  );

  return (
    <ListBoxRows>
      <AnimatePresence initial={revealedKeys.length > 0}>
        {props.mode === CompanyDocumentListMode.ReadOnly
          ? props.items.map((item) => (
              <AnimatedListItem key={item.key} revealIndex={revealedKeys.indexOf(item.key)}>
                <CompanyDocumentRow
                  origin={CompanyDocumentItemOrigin.Server}
                  mode={CompanyDocumentListMode.ReadOnly}
                  item={item}
                />
              </AnimatedListItem>
            ))
          : props.items.map((item) => (
              <AnimatedListItem key={item.key} revealIndex={revealedKeys.indexOf(item.key)}>
                {item.origin === CompanyDocumentItemOrigin.Server ? (
                  <CompanyDocumentRow
                    origin={CompanyDocumentItemOrigin.Server}
                    mode={CompanyDocumentListMode.Editable}
                    item={item}
                    onTypeChange={(documentType) => props.onTypeChange({ item, documentType })}
                    onDelete={() => props.onDelete(item)}
                  />
                ) : (
                  <CompanyDocumentRow
                    origin={CompanyDocumentItemOrigin.Browser}
                    item={item}
                    onDismiss={() => props.onDismiss(item)}
                  />
                )}
              </AnimatedListItem>
            ))}
      </AnimatePresence>
    </ListBoxRows>
  );
}
