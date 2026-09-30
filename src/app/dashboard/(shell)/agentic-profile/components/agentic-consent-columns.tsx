"use client";

import { Check, Info, X } from "@phosphor-icons/react";
import {
  AGENTIC_COLLECTED_ITEMS,
  AGENTIC_NEVER_COLLECTED_ITEMS,
} from "@/lib/constants/agentic-profile";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CONSENT_COLUMNS = [
  {
    title: "Collected",
    icon: Check,
    iconClassName: "text-primary",
    lines: AGENTIC_COLLECTED_ITEMS,
  },
  {
    title: "Never leaves your machine",
    icon: X,
    iconClassName: "text-muted-foreground",
    lines: AGENTIC_NEVER_COLLECTED_ITEMS,
  },
];

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Shared by the consent step and the Privacy tab, so what a candidate agreed to
// and what they can read back later are the same words.
/** What a connected machine uploads and what it keeps, side by side, with the caveats under them. */
export function AgenticConsentColumns() {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {CONSENT_COLUMNS.map(
          ({ title, icon: IconComponent, iconClassName, lines }) => (
            <div key={title} className="flex flex-col gap-2">
              <span className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                {title}
              </span>
              <ul className="flex flex-col gap-1 text-sm">
                {lines.map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <IconComponent
                      aria-hidden
                      weight="bold"
                      className={cn("mt-0.5 size-3.5 shrink-0", iconClassName)}
                    />
                    <span className="text-pretty">{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          ),
        )}
      </div>
      <p className="bg-muted/50 text-muted-foreground flex items-start gap-2 rounded-md px-3 py-2 text-xs text-pretty">
        <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
        <span>
          Shell commands can mention internal hostnames. New repositories only
          send their name until you press Keep, so you can exclude them first.
        </span>
      </p>
    </div>
  );
}
