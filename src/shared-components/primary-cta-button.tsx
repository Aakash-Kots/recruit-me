import type { ComponentProps } from "react";
import { GLASS_PRIMARY_CLASSES, GLASS_SURFACE_CLASSES } from "@/lib/constants/glass";
import { cn } from "@/lib/helpers/common/cn";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The variant is the point of this component, so callers cannot pick another.
type PrimaryCtaButtonProps = Omit<ComponentProps<typeof Button>, "variant">;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The main call to action on a surface: a turquoise-tinted glass pill, the labelled twin of the primary glass icon button. */
export function PrimaryCtaButton({ className, ...props }: PrimaryCtaButtonProps) {
  return (
    <Button
      variant="default"
      className={cn(
        GLASS_SURFACE_CLASSES,
        GLASS_PRIMARY_CLASSES,
        "active:scale-[0.98] disabled:shadow-none",
        className,
      )}
      {...props}
    />
  );
}
