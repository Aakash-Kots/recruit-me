"use client";

import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/shadcn-components/sheet";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkToolCardProps = {
  icon: Icon;
  title: string;
  /** The one line that says whether this tool is ready. */
  status: ReactNode;
  /** The card's small actions, sharing the row under the status equally. */
  children: ReactNode;
};

type WorkToolDetailsSheetProps = {
  /** The one element that opens the sheet; it must forward its ref, as `Button` does. */
  trigger: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A compact rounded card in the working screen's rail: icon chip, title, one status line, actions. */
export function WorkToolCard({
  icon: IconComponent,
  title,
  status,
  children,
}: WorkToolCardProps) {
  return (
    <section className="bg-card/50 border-border flex flex-col gap-3 rounded-xl border p-4">
      <div className="flex items-start gap-3">
        <span className="bg-muted text-foreground flex size-9 shrink-0 items-center justify-center rounded-lg">
          <IconComponent aria-hidden className="size-4.5" />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-sm font-semibold">{title}</h2>
          <div className="text-muted-foreground min-w-0 text-sm">{status}</div>
        </div>
      </div>
      <div className="grid auto-cols-fr grid-flow-col gap-2">{children}</div>
    </section>
  );
}

// The long-form half of a tool card: prose and fallbacks a candidate reads once,
// kept out of the rail so the rail stays glanceable.
/** A side sheet of a tool's details, opened by the caller's trigger. */
export function WorkToolDetailsSheet({
  trigger,
  title,
  description,
  children,
}: WorkToolDetailsSheetProps) {
  return (
    <Sheet>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b px-6 py-4">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
          {children}
        </div>
      </SheetContent>
    </Sheet>
  );
}
