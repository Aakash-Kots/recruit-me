import { Card } from "@/shadcn-components/card";
import { Skeleton } from "@/shadcn-components/skeleton";
import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SKELETON_CARD_COUNT = 4;

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function RoleCardSkeleton() {
  return (
    <Card className="h-full gap-0 py-0">
      <div className="flex flex-1 items-start gap-4 p-4">
        <Skeleton aria-hidden className="size-16 shrink-0 rounded-full motion-reduce:animate-none" />
        <div className="flex min-w-0 flex-1 flex-col gap-2 pt-1">
          <Skeleton aria-hidden className="h-4 w-2/5 rounded-sm motion-reduce:animate-none" />
          <div className="flex items-center gap-2">
            <Skeleton aria-hidden className="h-3 w-20 rounded-sm motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-5.5 w-16 rounded-full motion-reduce:animate-none" />
          </div>
          <Skeleton aria-hidden className="h-3 w-4/5 rounded-sm motion-reduce:animate-none" />
        </div>
      </div>
      <div className="border-t px-4 py-2.5">
        <Skeleton aria-hidden className="h-3 w-48 rounded-sm motion-reduce:animate-none" />
      </div>
    </Card>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// In a route group so a role's own pages, which sit beside it, never flash the list skeleton.
/** Placeholder shaped like the Roles header, the role search and a grid of role cards while the list loads. */
export default function RolesLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <PageHeader
        title="Roles"
        actions={
          <Skeleton aria-hidden className="size-9 rounded-full motion-reduce:animate-none" />
        }
      />
      <div className="flex flex-col gap-4">
        <Skeleton aria-hidden className="h-9 w-full max-w-md rounded-md motion-reduce:animate-none" />
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: SKELETON_CARD_COUNT }, (_, index) => (
            <RoleCardSkeleton key={index} />
          ))}
        </div>
      </div>
    </div>
  );
}
