import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { Skeleton } from "@/shadcn-components/skeleton";
import {
  ListBox,
  ListBoxHeader,
  ListBoxRow,
  ListBoxRows,
} from "@/shared-components/list-box";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ConnectBoxSkeleton() {
  return (
    <ListBox>
      <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
        <div className="flex flex-col gap-1.5 py-1.5">
          <Skeleton aria-hidden className="h-3 w-36 rounded-sm motion-reduce:animate-none" />
          <Skeleton aria-hidden className="h-2.5 w-3/4 rounded-sm motion-reduce:animate-none" />
        </div>
      </ListBoxHeader>
      <ListBoxRows>
        <ListBoxRow>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <Skeleton aria-hidden className="h-2.5 w-16 rounded-sm motion-reduce:animate-none" />
            <div className="flex items-stretch gap-2">
              <Skeleton aria-hidden className="h-8 flex-1 rounded motion-reduce:animate-none" />
              <Skeleton aria-hidden className="size-8 shrink-0 rounded motion-reduce:animate-none" />
            </div>
          </div>
        </ListBoxRow>
      </ListBoxRows>
    </ListBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Connected apps skeleton: the connect box, then the connection rows. */
export default function ConnectedAppsLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <ConnectBoxSkeleton />
      <SkeletonRows rowCount={2} hasAvatar hasTrailingLabel hasHeader />
    </div>
  );
}
