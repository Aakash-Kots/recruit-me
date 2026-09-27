"use client";

import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { cn } from "@/lib/helpers/common/cn";
import { Button } from "@/shadcn-components/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shadcn-components/tooltip";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GlassIconButtonBaseProps = {
  variant: GlassIconButtonVariant;
  /** Read by screen readers and shown as the tooltip, since the button has no visible text. */
  label: string;
  /** The icon, marked aria-hidden by the caller. */
  children: ReactNode;
};

type GlassIconButtonLinkProps = GlassIconButtonBaseProps & {
  href: string;
};

// The remaining button props pass through so the button can sit under a Radix
// `asChild` trigger (dialog, dropdown), which hands it a ref, handlers and aria.
type GlassIconButtonActionProps = GlassIconButtonBaseProps &
  Omit<
    ComponentProps<typeof Button>,
    "variant" | "size" | "asChild" | "children" | "aria-label"
  > & {
    href?: never;
  };

type GlassIconButtonProps = GlassIconButtonLinkProps | GlassIconButtonActionProps;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// The before: line is the top-edge sheen that makes the translucent fill read as glass.
const GLASS_ICON_BUTTON_BASE_CLASSES =
  "relative size-9 overflow-hidden border shadow-sm backdrop-blur-md transition-colors active:scale-[0.96] before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-linear-to-r before:from-transparent before:via-glass-highlight before:to-transparent [&_svg:not([class*='size-'])]:size-[18px]";

// Dark mode's primary is near-white turquoise, so its tint and border sit lower.
const GLASS_ICON_BUTTON_VARIANT_CLASSES: Record<GlassIconButtonVariant, string> = {
  [GlassIconButtonVariant.Primary]:
    "border-primary/40 bg-primary/10 text-primary hover:border-primary/60 hover:bg-primary/15 hover:text-primary dark:border-primary/30 dark:bg-primary/12 dark:hover:bg-primary/18",
  [GlassIconButtonVariant.Secondary]:
    "border-glass-border bg-glass text-muted-foreground hover:border-border hover:bg-glass hover:text-foreground dark:hover:bg-glass",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A circular, frosted, icon-only button or link whose label shows as a tooltip. */
export function GlassIconButton(props: GlassIconButtonProps) {
  const className = cn(
    GLASS_ICON_BUTTON_BASE_CLASSES,
    GLASS_ICON_BUTTON_VARIANT_CLASSES[props.variant],
  );

  if (props.href !== undefined) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button asChild variant="ghost" size="icon" className={className}>
            <Link href={props.href} aria-label={props.label}>
              {props.children}
            </Link>
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">{props.label}</TooltipContent>
      </Tooltip>
    );
  }

  const {
    variant: _variant,
    label,
    children,
    className: callerClassName,
    href: _href,
    ...buttonProps
  } = props;
  const button = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      className={cn(className, callerClassName)}
      {...buttonProps}
    >
      {children}
    </Button>
  );

  // A disabled button fires no pointer events, so the tooltip hangs off a wrapper.
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {buttonProps.disabled === true ? <span className="inline-flex">{button}</span> : button}
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}
