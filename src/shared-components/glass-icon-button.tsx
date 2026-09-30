"use client";

import type { ComponentProps, ReactNode } from "react";
import Link from "next/link";
import {
  GLASS_PRIMARY_CLASSES,
  GLASS_SECONDARY_CLASSES,
  GLASS_SURFACE_CLASSES,
} from "@/lib/constants/glass";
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
  /** Opens an off-site URL in a new tab instead of routing within the app. */
  isExternal?: boolean;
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

const GLASS_ICON_BUTTON_VARIANT_CLASSES: Record<GlassIconButtonVariant, string> = {
  [GlassIconButtonVariant.Primary]: GLASS_PRIMARY_CLASSES,
  [GlassIconButtonVariant.Secondary]: GLASS_SECONDARY_CLASSES,
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A circular, frosted, icon-only button or link whose label shows as a tooltip. */
export function GlassIconButton(props: GlassIconButtonProps) {
  const className = cn(
    GLASS_SURFACE_CLASSES,
    "size-9 active:scale-[0.96] [&_svg:not([class*='size-'])]:size-[18px]",
    GLASS_ICON_BUTTON_VARIANT_CLASSES[props.variant],
  );

  if (props.href !== undefined) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Button asChild variant="ghost" size="icon" className={className}>
            {props.isExternal === true ? (
              <a
                href={props.href}
                target="_blank"
                rel="noreferrer"
                aria-label={`${props.label} (opens in a new tab)`}
              >
                {props.children}
              </a>
            ) : (
              <Link href={props.href} aria-label={props.label}>
                {props.children}
              </Link>
            )}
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
