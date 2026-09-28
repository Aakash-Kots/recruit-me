"use client";

import type { ReactNode } from "react";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchStatusScreenProps = {
  icon: ReactNode;
  title: string;
  description: string;
  onRetry: (() => void) | null;
  isRetrying: boolean;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A centred status message shown in place of the panes, with an optional retry. */
export function WorkbenchStatusScreen({
  icon,
  title,
  description,
  onRetry,
  isRetrying,
}: WorkbenchStatusScreenProps) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-8">
      {icon}
      <span className="text-sm font-medium">{title}</span>
      <span className="text-muted-foreground max-w-sm text-center text-sm text-pretty">
        {description}
      </span>
      {onRetry === null ? null : (
        <PrimaryCtaButton
          type="button"
          size="sm"
          className="cursor-pointer"
          disabled={isRetrying}
          onClick={onRetry}
        >
          {isRetrying ? "Starting…" : "Try again"}
        </PrimaryCtaButton>
      )}
    </div>
  );
}
