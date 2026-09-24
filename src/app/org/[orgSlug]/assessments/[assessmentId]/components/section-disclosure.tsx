import { CaretRight } from "@phosphor-icons/react/ssr";
import type { ReactNode } from "react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shadcn-components/collapsible";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SectionDisclosureProps = {
  label: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The caret reads Radix's data-state, so the fold works without client state here.
/** A folded "▸ label" row holding a section's secondary detail. */
export function SectionDisclosure({ label, children }: SectionDisclosureProps) {
  return (
    <Collapsible className="flex flex-col gap-3">
      <CollapsibleTrigger className="group text-muted-foreground hover:text-foreground flex w-fit cursor-pointer items-center gap-1.5 text-sm transition-colors">
        <CaretRight
          aria-hidden
          className="size-3.5 transition-transform group-data-[state=open]:rotate-90"
        />
        {label}
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-4">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
