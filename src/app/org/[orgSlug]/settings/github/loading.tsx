import { SettingsBoxHeaderSkeleton } from "@/app/org/[orgSlug]/settings/components/settings-box-header-skeleton";
import { Skeleton } from "@/shadcn-components/skeleton";
import { ListBox, ListBoxFooter } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PERMISSION_LABEL_COUNT = 4;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function InstallationFactsSkeleton() {
  return (
    <div className="flex flex-col gap-2 px-4 py-4">
      <div className="flex items-center gap-2">
        <Skeleton aria-hidden className="size-4 rounded-full motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-3.5 w-32 rounded-sm motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-5.5 w-16 rounded-full motion-reduce:animate-none" />
      </div>
      <Skeleton aria-hidden className="h-3 w-56 rounded-sm motion-reduce:animate-none" />
      <div className="flex flex-wrap gap-1.5">
        {Array.from({ length: PERMISSION_LABEL_COUNT }, (_, index) => (
          <Skeleton key={index} aria-hidden className="h-5.5 w-28 rounded-full motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the GitHub installation box and its connect footer, under the Settings header. */
export default function GithubSettingsLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <ListBox>
        <SettingsBoxHeaderSkeleton />
        <InstallationFactsSkeleton />
        <ListBoxFooter>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton aria-hidden className="h-8 w-48 rounded-full motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-8 w-24 rounded-full motion-reduce:animate-none" />
          </div>
        </ListBoxFooter>
      </ListBox>
    </div>
  );
}
