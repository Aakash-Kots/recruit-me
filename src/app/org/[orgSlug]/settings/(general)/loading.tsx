import { SettingsBoxHeaderSkeleton } from "@/app/org/[orgSlug]/settings/components/settings-box-header-skeleton";
import { AI_KEY_PROVIDERS } from "@/lib/constants/ai-keys";
import { Skeleton } from "@/shadcn-components/skeleton";
import { ListBox, ListBoxFooter, ListBoxRow, ListBoxRows } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const WORKSPACE_FIELD_COUNT = 2;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function WorkspaceSettingsFormSkeleton() {
  return (
    <ListBox>
      <SettingsBoxHeaderSkeleton />
      <div className="flex max-w-2xl flex-col gap-4 px-4 py-4">
        {Array.from({ length: WORKSPACE_FIELD_COUNT }, (_, index) => (
          <div key={index} className="flex flex-col gap-1.5">
            <Skeleton aria-hidden className="h-3.5 w-12 rounded-sm motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-9 w-full rounded-md motion-reduce:animate-none" />
          </div>
        ))}
      </div>
      <ListBoxFooter>
        <div className="flex w-full justify-end">
          <Skeleton aria-hidden className="h-8 w-16 rounded-full motion-reduce:animate-none" />
        </div>
      </ListBoxFooter>
    </ListBox>
  );
}

function AiKeysSettingsCardSkeleton() {
  return (
    <ListBox>
      <SettingsBoxHeaderSkeleton />
      <ListBoxRows>
        {AI_KEY_PROVIDERS.map((provider) => (
          <ListBoxRow key={provider}>
            <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-col gap-1.5">
                <Skeleton aria-hidden className="h-3.5 w-24 rounded-sm motion-reduce:animate-none" />
                <Skeleton aria-hidden className="h-3 w-16 rounded-sm motion-reduce:animate-none" />
              </div>
              <Skeleton aria-hidden className="h-8 w-24 shrink-0 rounded-full motion-reduce:animate-none" />
            </div>
          </ListBoxRow>
        ))}
      </ListBoxRows>
    </ListBox>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// In a route group so the other settings tabs, which sit beside it, never flash this skeleton.
/** Placeholder shaped like the workspace name form and the candidate AI keys box, under the Settings header. */
export default function GeneralSettingsLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <WorkspaceSettingsFormSkeleton />
      <AiKeysSettingsCardSkeleton />
    </div>
  );
}
