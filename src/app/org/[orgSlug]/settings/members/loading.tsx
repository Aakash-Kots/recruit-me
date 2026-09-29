import { SettingsBoxHeaderSkeleton } from "@/app/org/[orgSlug]/settings/components/settings-box-header-skeleton";
import { cn } from "@/lib/helpers/common/cn";
import { Skeleton } from "@/shadcn-components/skeleton";
import { ListBox, ListBoxRow, ListBoxRows } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type InviteBoxSkeletonProps = {
  /** Width classes of the form's fields, in order, before its submit button. */
  fieldWidths: readonly string[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const MEMBER_ROW_COUNT = 3;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function MemberListSkeleton() {
  return (
    <ListBox>
      <SettingsBoxHeaderSkeleton />
      <ListBoxRows>
        {Array.from({ length: MEMBER_ROW_COUNT }, (_, index) => (
          <ListBoxRow key={index}>
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Skeleton aria-hidden className="size-8 shrink-0 rounded-full motion-reduce:animate-none" />
              <div className="flex min-w-0 flex-col gap-1.5">
                <Skeleton aria-hidden className="h-3.5 w-32 rounded-sm motion-reduce:animate-none" />
                <Skeleton aria-hidden className="h-3 w-48 rounded-sm motion-reduce:animate-none" />
              </div>
            </div>
            <Skeleton aria-hidden className="h-9 w-28 shrink-0 rounded-md motion-reduce:animate-none" />
          </ListBoxRow>
        ))}
      </ListBoxRows>
    </ListBox>
  );
}

// The invite and join-link boxes share one shape: a header, a one-row form, then a row list.
function InviteBoxSkeleton({ fieldWidths }: InviteBoxSkeletonProps) {
  return (
    <ListBox>
      <SettingsBoxHeaderSkeleton />
      <div className="border-border flex max-w-2xl flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-end">
        {fieldWidths.map((width, index) => (
          <div key={index} className={cn("flex flex-col gap-1.5", width)}>
            <Skeleton aria-hidden className="h-3.5 w-14 rounded-sm motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-9 w-full rounded-md motion-reduce:animate-none" />
          </div>
        ))}
        <Skeleton aria-hidden className="h-9 w-28 shrink-0 rounded-full motion-reduce:animate-none" />
      </div>
      <ListBoxRows>
        <ListBoxRow>
          <Skeleton aria-hidden className="h-3.5 w-44 rounded-sm motion-reduce:animate-none" />
        </ListBoxRow>
      </ListBoxRows>
    </ListBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Shaped for a manager, who also sees the invite tools; a member's page is the list alone.
/** Placeholder shaped like the member list, the email invite box and the join links box, under the Settings header. */
export default function MembersSettingsLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <MemberListSkeleton />
      <InviteBoxSkeleton fieldWidths={["flex-1", "sm:w-36"]} />
      <InviteBoxSkeleton fieldWidths={["sm:w-36", "sm:w-36"]} />
    </div>
  );
}
