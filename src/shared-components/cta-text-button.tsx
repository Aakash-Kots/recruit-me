import type { ComponentProps } from "react";
import {
  GLASS_PRIMARY_CLASSES,
  GLASS_SECONDARY_CLASSES,
  GLASS_SURFACE_CLASSES,
} from "@/lib/constants/glass";
import { CtaTextButtonVariant } from "@/lib/enums/cta-text-button";
import { cn } from "@/lib/helpers/common/cn";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

// The glass is the point of this component, so the shadcn variant is replaced by ours.
type CtaTextButtonProps = Omit<ComponentProps<typeof Button>, "variant"> & {
  variant: CtaTextButtonVariant;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CTA_TEXT_BUTTON_VARIANT_CLASSES: Record<CtaTextButtonVariant, string> = {
  [CtaTextButtonVariant.Primary]: GLASS_PRIMARY_CLASSES,
  [CtaTextButtonVariant.Secondary]: GLASS_SECONDARY_CLASSES,
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A labelled glass pill call to action, the text twin of the glass icon button. */
export function CtaTextButton({
  variant,
  className,
  ...props
}: CtaTextButtonProps) {
  return (
    <Button
      variant="default"
      className={cn(
        GLASS_SURFACE_CLASSES,
        CTA_TEXT_BUTTON_VARIANT_CLASSES[variant],
        "cursor-pointer active:scale-[0.98] disabled:shadow-none",
        className,
      )}
      {...props}
    />
  );
}
