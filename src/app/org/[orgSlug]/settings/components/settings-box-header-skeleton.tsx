import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { Skeleton } from "@/shadcn-components/skeleton";
import { ListBoxHeader } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A settings box's title and description line as placeholders, sized like `SettingsBoxHeader`. */
export function SettingsBoxHeaderSkeleton() {
  return (
    <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
      <div className="flex w-full flex-col gap-1.5 py-1.5">
        <Skeleton aria-hidden className="h-3 w-36 rounded-sm motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-2.5 w-3/4 rounded-sm motion-reduce:animate-none" />
      </div>
    </ListBoxHeader>
  );
}
