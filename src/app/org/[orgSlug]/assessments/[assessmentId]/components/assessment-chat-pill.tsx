"use client";

import { useRef, useState } from "react";
import { Sparkle } from "@phosphor-icons/react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useAssessmentChatSocket } from "@/hooks/use-assessment-chat-socket";
import {
  Dialog,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from "@/shadcn-components/dialog";
import { useAssessmentChatStore } from "@/stores/assessment-chat-store";
import { AssessmentChatOverlay } from "@/app/org/[orgSlug]/assessments/[assessmentId]/components/assessment-chat-overlay";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentChatPillProps = {
  organizationId: string;
  assessmentId: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Mounted once by the assessment layout so a turn started here keeps streaming into
// the store whether the overlay is open or closed; the socket outlives the surface.
/** A floating pill that expands into the assessment chat over a dimmed backdrop. */
export function AssessmentChatPill({
  organizationId,
  assessmentId,
}: AssessmentChatPillProps) {
  const handle = useAssessmentChatSocket({ organizationId, assessmentId });
  const isTurnActive = useAssessmentChatStore((state) => state.isTurnActive);

  const [isOpen, setIsOpen] = useState(false);
  const initializedRef = useRef(false);

  async function handleOpen(): Promise<void> {
    setIsOpen(true);
    if (initializedRef.current) return;
    initializedRef.current = true;
    const threads = await handle.refreshThreads();
    handle.openThread(threads[0]?.id ?? null);
  }

  return (
    <>
      {!isOpen && (
        <button
          type="button"
          onClick={() => void handleOpen()}
          className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 cursor-pointer items-center gap-2 rounded-full border border-border bg-background px-4 py-2 text-sm font-medium shadow-lg hover:bg-accent"
        >
          <Sparkle className="text-primary" weight="fill" />
          Ask about this assessment
          {isTurnActive && (
            <span className="text-xs text-muted-foreground">answering…</span>
          )}
        </button>
      )}

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogPortal>
          <DialogOverlay className="backdrop-blur-sm" />
          <DialogPrimitive.Content
            aria-describedby={undefined}
            className="fixed bottom-6 left-1/2 z-50 w-[min(40rem,calc(100%-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border bg-background shadow-lg outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
          >
            <DialogTitle className="sr-only">Assessment assistant</DialogTitle>
            <AssessmentChatOverlay handle={handle} />
          </DialogPrimitive.Content>
        </DialogPortal>
      </Dialog>
    </>
  );
}
