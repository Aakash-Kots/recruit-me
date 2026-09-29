import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { Skeleton } from "@/shadcn-components/skeleton";
import { ListBox, ListBoxHeader, ListBoxRow, ListBoxRows } from "@/shared-components/list-box";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DETAIL_ROW_COUNT = 3;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The title is static, so it paints for real; its meta line depends on whether
// GitHub is linked, so that waits with the connection box below.
/** Placeholder shaped like the GitHub header and its Connection box of account details while the connection loads. */
export default function GithubLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <PageHeader
        title="GitHub"
        meta={<Skeleton aria-hidden className="h-4 w-80 max-w-full rounded-sm motion-reduce:animate-none" />}
      />
      <ListBox>
        <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
          <h2 className="text-sm font-semibold">Connection</h2>
          <Skeleton aria-hidden className="h-8 w-36 rounded-full motion-reduce:animate-none" />
        </ListBoxHeader>
        <ListBoxRows>
          {Array.from({ length: DETAIL_ROW_COUNT }, (_, index) => (
            <ListBoxRow key={index}>
              <div className="w-28 shrink-0">
                <Skeleton aria-hidden className="h-4 w-16 rounded-sm motion-reduce:animate-none" />
              </div>
              <Skeleton aria-hidden className="h-4 w-40 rounded-sm motion-reduce:animate-none" />
            </ListBoxRow>
          ))}
        </ListBoxRows>
      </ListBox>
    </div>
  );
}
