import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { Skeleton } from "@/shadcn-components/skeleton";
import { ListBox, ListBoxHeader, ListBoxRow, ListBoxRows } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SkeletonRowsProps = {
  rowCount: number;
  hasAvatar: boolean;
  hasTrailingLabel: boolean;
  hasHeader: boolean;
};

type SkeletonRowProps = {
  hasAvatar: boolean;
  hasTrailingLabel: boolean;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function SkeletonRow({ hasAvatar, hasTrailingLabel }: SkeletonRowProps) {
  return (
    <ListBoxRow>
      {hasAvatar ? (
        <Skeleton aria-hidden className="size-8 shrink-0 rounded-full motion-reduce:animate-none" />
      ) : null}
      <div className="flex flex-col gap-1.5">
        <Skeleton aria-hidden className="h-2.5 w-2/5 rounded-sm motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-2 w-1/4 rounded-sm motion-reduce:animate-none" />
      </div>
      {hasTrailingLabel ? (
        <Skeleton aria-hidden className="ml-auto h-5 w-16 rounded-full motion-reduce:animate-none" />
      ) : null}
    </ListBoxRow>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A ListBox shaped like real rows, shown while their data is still loading. */
export function SkeletonRows({ rowCount, hasAvatar, hasTrailingLabel, hasHeader }: SkeletonRowsProps) {
  return (
    <div aria-busy="true">
      <span className="sr-only">Loading</span>
      <ListBox>
        {hasHeader ? (
          <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
            <Skeleton aria-hidden className="h-2.5 w-32 rounded-sm motion-reduce:animate-none" />
          </ListBoxHeader>
        ) : null}
        <ListBoxRows>
          {Array.from({ length: rowCount }, (_, index) => (
            <SkeletonRow key={index} hasAvatar={hasAvatar} hasTrailingLabel={hasTrailingLabel} />
          ))}
        </ListBoxRows>
      </ListBox>
    </div>
  );
}
