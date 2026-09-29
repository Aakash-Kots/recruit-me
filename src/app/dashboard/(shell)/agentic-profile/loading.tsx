import { AgenticIntro } from "@/app/dashboard/(shell)/agentic-profile/components/agentic-intro";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { Skeleton } from "@/shadcn-components/skeleton";
import { ListBox, ListBoxHeader } from "@/shared-components/list-box";
import { SkeletonRows } from "@/shared-components/skeleton-rows";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CONSENT_LINE_COUNT = 5;

const LIST_ROW_COUNT = 3;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The intro is static, so it paints for real; the connect card, machines and
// projects wait on the candidate's rows.
/** Placeholder shaped like the agentic profile page: intro, connect card, machines and projects. */
export default function AgenticProfileLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <AgenticIntro />
      <ListBox>
        <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
          <h2 className="text-sm font-semibold">Connect a machine</h2>
        </ListBoxHeader>
        <div className="grid gap-5 p-4 sm:grid-cols-2">
          {Array.from({ length: 2 }, (_, column) => (
            <div key={column} className="flex flex-col gap-2">
              <Skeleton
                aria-hidden
                className="h-3 w-24 rounded-sm motion-reduce:animate-none"
              />
              {Array.from({ length: CONSENT_LINE_COUNT }, (_, line) => (
                <Skeleton
                  key={line}
                  aria-hidden
                  className="h-3.5 w-4/5 rounded-sm motion-reduce:animate-none"
                />
              ))}
            </div>
          ))}
        </div>
      </ListBox>
      <SkeletonRows
        rowCount={LIST_ROW_COUNT}
        hasAvatar={false}
        hasTrailingLabel
        hasHeader
      />
      <SkeletonRows
        rowCount={LIST_ROW_COUNT}
        hasAvatar={false}
        hasTrailingLabel
        hasHeader
      />
    </div>
  );
}
