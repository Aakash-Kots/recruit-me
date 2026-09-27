import type { ComponentProps } from "react";
import { cn } from "@/lib/helpers/common/cn";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The variant is the point of this component, so callers cannot pick another.
type PrimaryCtaButtonProps = Omit<ComponentProps<typeof Button>, "variant">;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

/**
 * Lifts the brand pill in light mode with a tinted drop shadow and a top-edge
 * highlight, and presses it in on click. Dark mode's fill is near-white, where a
 * glow reads as a halo and brightening does nothing, so it stays flat and dims
 * on hover instead.
 */
const PRIMARY_CTA_CLASSES =
  "shadow-sm shadow-primary/25 inset-shadow-xs inset-shadow-primary-foreground/20 hover:bg-primary hover:shadow-md hover:brightness-110 active:scale-[0.98] active:shadow-xs disabled:shadow-none dark:shadow-none dark:inset-shadow-none dark:hover:brightness-95";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The main call to action on a surface: the brand-coloured soft pill. */
export function PrimaryCtaButton({ className, ...props }: PrimaryCtaButtonProps) {
  return <Button variant="default" className={cn(PRIMARY_CTA_CLASSES, className)} {...props} />;
}
