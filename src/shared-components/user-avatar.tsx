import { User } from "@phosphor-icons/react/ssr";
import { AvatarSize } from "@/lib/enums/avatar";
import { toInitials } from "@/lib/helpers/common/to-initials";
import { Avatar, AvatarFallback, AvatarImage } from "@/shadcn-components/avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type UserAvatarProps = {
  name: string;
  image: string | null;
  size: AvatarSize;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const USER_AVATAR_SIZE_CLASSES: Record<AvatarSize, string> = {
  [AvatarSize.Xs]: "size-5 text-[9px]",
  [AvatarSize.Sm]: "size-6 text-[10px]",
  [AvatarSize.Md]: "size-8 text-xs",
  [AvatarSize.Lg]: "size-13 text-base",
  [AvatarSize.Xl]: "size-60 text-6xl border border-border",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Radix Avatar only swaps in the image once it has loaded, so a broken URL
// falls back to initials without ever flashing a broken-image icon or
// triggering a hydration mismatch.
/** A person's picture or initials, at one of the shared avatar sizes. */
export function UserAvatar({ name, image, size }: UserAvatarProps) {
  const initials = toInitials(name);

  return (
    <Avatar className={USER_AVATAR_SIZE_CLASSES[size]}>
      {image === null ? null : <AvatarImage src={image} alt={name} />}
      <AvatarFallback className="bg-muted font-semibold text-muted-foreground">
        {initials === "" ? (
          <User className="size-1/2" aria-hidden />
        ) : (
          initials
        )}
      </AvatarFallback>
    </Avatar>
  );
}
