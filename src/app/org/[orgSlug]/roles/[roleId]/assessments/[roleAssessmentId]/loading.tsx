import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Placeholder shaped like the assessment studio's header and editor column while it loads. */
export default function RoleAssessmentLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>

      <div className="border-border flex items-center gap-3 border-b pb-4">
        <Skeleton aria-hidden className="h-7 w-64 rounded-sm motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-6 w-16 rounded-full motion-reduce:animate-none" />
      </div>

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <Skeleton aria-hidden className="h-9 w-3/4 rounded-md motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-6 w-1/2 rounded-md motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-80 w-full rounded-md motion-reduce:animate-none" />
      </div>
    </div>
  );
}
