import type { VariantProps } from "class-variance-authority";
import { Gear, MagnifyingGlass, Plus } from "@phosphor-icons/react/ssr";
import { AvatarSize } from "@/lib/enums/avatar";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { Button, buttonVariants } from "@/shadcn-components/button";
import { BrandMark } from "@/shared-components/brand-mark";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { UserAvatar } from "@/shared-components/user-avatar";
import { WorkspaceMark } from "@/shared-components/workspace-mark";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type KitButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;
type KitButtonSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>;

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BUTTON_VARIANTS: readonly KitButtonVariant[] = [
  "default",
  "destructive",
  "danger",
  "outline",
  "secondary",
  "ghost",
  "link",
];

const BUTTON_SIZES: readonly KitButtonSize[] = ["default", "sm", "xs"];

const PRIMARY_CTA_SIZES: readonly KitButtonSize[] = ["lg", "default", "sm", "xs"];

const BUTTON_ICON_SIZES: readonly KitButtonSize[] = ["icon", "icon-xs", "icon-sm", "icon-lg"];

const AVATAR_SIZES: readonly AvatarSize[] = Object.values(AvatarSize);

const KIT_AVATAR_IMAGE_URL = "https://avatars.githubusercontent.com/u/9919?v=4";
const KIT_BROKEN_AVATAR_IMAGE_URL = "https://avatars.githubusercontent.com/u/0-broken";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** PrimaryCtaButton at four sizes plus disabled, every Button variant at three sizes, the icon-only sizes, and a disabled row. */
export function KitButtonsSection() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {PRIMARY_CTA_SIZES.map((size) => (
          <PrimaryCtaButton key={size} size={size}>
            <Plus />
            Primary CTA {size}
          </PrimaryCtaButton>
        ))}
        <PrimaryCtaButton disabled>Primary CTA disabled</PrimaryCtaButton>
      </div>
      <div className="flex flex-col gap-3">
        {BUTTON_SIZES.map((size) => (
          <div key={size} className="flex flex-wrap items-center gap-2">
            {BUTTON_VARIANTS.map((variant) => (
              <Button key={variant} variant={variant} size={size}>
                {variant}
              </Button>
            ))}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {BUTTON_ICON_SIZES.map((size) => (
          <Button key={size} variant="outline" size={size} aria-label="Add">
            <Plus />
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {BUTTON_VARIANTS.map((variant) => (
          <Button key={variant} variant={variant} disabled>
            {variant}
          </Button>
        ))}
      </div>
    </div>
  );
}

/** GlassIconButton in both variants, as a link and a button, and disabled. */
export function KitGlassIconButtonsSection() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <GlassIconButton variant={GlassIconButtonVariant.Secondary} label="Settings (link)" href="#">
        <Gear aria-hidden />
      </GlassIconButton>
      <GlassIconButton variant={GlassIconButtonVariant.Secondary} label="Add (button)">
        <Plus aria-hidden />
      </GlassIconButton>
      <GlassIconButton variant={GlassIconButtonVariant.Primary} label="Find candidates (link)" href="#">
        <MagnifyingGlass aria-hidden />
      </GlassIconButton>
      <GlassIconButton variant={GlassIconButtonVariant.Primary} label="Add (button)">
        <Plus aria-hidden />
      </GlassIconButton>
      <GlassIconButton variant={GlassIconButtonVariant.Secondary} label="Disabled secondary" disabled>
        <Gear aria-hidden />
      </GlassIconButton>
      <GlassIconButton variant={GlassIconButtonVariant.Primary} label="Disabled primary" disabled>
        <Plus aria-hidden />
      </GlassIconButton>
    </div>
  );
}

/** UserAvatar at every size, with a working image, a broken image, no image, and a blank name. */
export function KitAvatarsSection() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        {AVATAR_SIZES.map((size) => (
          <UserAvatar key={size} name="Ada Lovelace" image={KIT_AVATAR_IMAGE_URL} size={size} />
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {AVATAR_SIZES.map((size) => (
          <UserAvatar key={size} name="Ada Lovelace" image={KIT_BROKEN_AVATAR_IMAGE_URL} size={size} />
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {AVATAR_SIZES.map((size) => (
          <UserAvatar key={size} name="Ada Lovelace" image={null} size={size} />
        ))}
      </div>
      <UserAvatar name="" image={null} size={AvatarSize.Md} />
    </div>
  );
}

/** WorkspaceMark at every size, and BrandMark with and without its wordmark. */
export function KitMarksSection() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        {AVATAR_SIZES.map((size) => (
          <WorkspaceMark key={size} name="northwind" size={size} />
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <BrandMark hasWordmark={false} />
        <BrandMark hasWordmark />
      </div>
    </div>
  );
}
