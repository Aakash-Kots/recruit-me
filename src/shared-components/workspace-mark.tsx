import { AvatarSize } from "@/lib/enums/avatar";
import { cn } from "@/lib/helpers/common/cn";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkspaceMarkProps = {
  name: string;
  size: AvatarSize;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WORKSPACE_MARK_SIZE_CLASSES: Record<AvatarSize, string> = {
  [AvatarSize.Xs]: "size-4.5 rounded-sm text-[10px]",
  [AvatarSize.Sm]: "size-7 rounded-md text-xs",
  [AvatarSize.Md]: "size-8 rounded-md text-sm",
  [AvatarSize.Lg]: "size-12 rounded-lg text-xl",
  [AvatarSize.Xl]: "size-16 rounded-xl text-2xl",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The workspace name is always rendered next to this mark, so the glyph itself
// stays decorative rather than duplicating the name for assistive tech.
/** A square glyph showing a workspace's first character, at one of the shared avatar sizes. */
export function WorkspaceMark({ name, size }: WorkspaceMarkProps) {
  const glyph = (Array.from(name.trim())[0] ?? "").toUpperCase();

  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center border border-border bg-accent font-semibold text-accent-foreground",
        WORKSPACE_MARK_SIZE_CLASSES[size],
      )}
    >
      {glyph}
    </span>
  );
}
