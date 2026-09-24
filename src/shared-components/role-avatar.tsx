import { Kanban } from "@phosphor-icons/react/ssr";
import {
  ROLE_AVATAR_DIRECTORY,
  ROLE_CATEGORY_LABELS,
} from "@/lib/constants/roles";
import { AvatarSize } from "@/lib/enums/avatar";
import type { RoleCategory } from "@/lib/enums/roles";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/shadcn-components/avatar";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RoleAvatarProps = {
  category: RoleCategory;
  size: AvatarSize;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const ROLE_AVATAR_SIZE_CLASSES: Record<AvatarSize, string> = {
  [AvatarSize.Xs]: "size-5",
  [AvatarSize.Sm]: "size-6",
  [AvatarSize.Md]: "size-10",
  [AvatarSize.Lg]: "size-16",
  [AvatarSize.Xl]: "size-24",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The avatars are generated assets, so a category whose file is missing falls back
// to the role icon rather than a broken image.
/** The illustrated avatar for a role's category, at one of the shared avatar sizes. */
export function RoleAvatar({ category, size }: RoleAvatarProps) {
  return (
    <Avatar className={ROLE_AVATAR_SIZE_CLASSES[size]}>
      <AvatarImage
        src={`${ROLE_AVATAR_DIRECTORY}/${category}.webp`}
        alt={ROLE_CATEGORY_LABELS[category]}
      />
      <AvatarFallback className="bg-muted text-muted-foreground">
        <Kanban className="size-1/2" aria-hidden />
      </AvatarFallback>
    </Avatar>
  );
}
