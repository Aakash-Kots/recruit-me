import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EXPLORER_ROW_WIDTHS = ["w-24", "w-32", "w-20", "w-28", "w-16", "w-24", "w-32", "w-20"];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function HeaderSkeleton() {
  return (
    <div className="border-border flex h-10 shrink-0 items-center gap-3 border-b px-3">
      <Skeleton aria-hidden className="size-5 rounded-md motion-reduce:animate-none" />
      <Skeleton aria-hidden className="h-4 w-56 motion-reduce:animate-none" />
      <div className="flex-1" />
      <Skeleton aria-hidden className="h-6 w-20 rounded-full motion-reduce:animate-none" />
      <Skeleton aria-hidden className="h-4 w-14 motion-reduce:animate-none" />
      <Skeleton aria-hidden className="h-6 w-16 rounded-full motion-reduce:animate-none" />
      <Skeleton aria-hidden className="h-7 w-20 rounded-full motion-reduce:animate-none" />
    </div>
  );
}

function SidebarSkeleton() {
  return (
    <div className="border-border flex w-[18%] min-w-40 shrink-0 flex-col gap-2 border-r p-3">
      <Skeleton aria-hidden className="mb-1 h-3 w-16 motion-reduce:animate-none" />
      {EXPLORER_ROW_WIDTHS.map((width, index) => (
        <Skeleton
          aria-hidden
          // Fixed rows that never reorder, so the index is a stable key.
          key={index}
          className={`h-3.5 ${width} motion-reduce:animate-none`}
        />
      ))}
    </div>
  );
}

function EditorSkeleton() {
  return (
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="border-border flex h-10 shrink-0 items-center gap-2 border-b px-3">
        <Skeleton aria-hidden className="h-5 w-28 motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-5 w-24 motion-reduce:animate-none" />
      </div>
      <div className="flex-1" />
      <div className="border-border flex h-[35%] shrink-0 flex-col gap-2 border-t p-3">
        <Skeleton aria-hidden className="h-3 w-20 motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-3.5 w-64 motion-reduce:animate-none" />
      </div>
    </div>
  );
}

function QuestionPanelSkeleton() {
  return (
    <div className="border-border flex w-[24%] min-w-56 shrink-0 flex-col gap-4 border-l p-4">
      <div className="flex items-center justify-between">
        <Skeleton aria-hidden className="h-3 w-24 motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-2 w-16 motion-reduce:animate-none" />
      </div>
      <Skeleton aria-hidden className="aspect-video w-full rounded-xl motion-reduce:animate-none" />
      <Skeleton aria-hidden className="h-1 w-full motion-reduce:animate-none" />
      <div className="flex flex-col gap-2">
        <Skeleton aria-hidden className="h-4 w-full motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-4 w-11/12 motion-reduce:animate-none" />
        <Skeleton aria-hidden className="h-4 w-2/3 motion-reduce:animate-none" />
      </div>
      <div className="flex-1" />
      <Skeleton aria-hidden className="h-9 w-full rounded-full motion-reduce:animate-none" />
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The follow-up workbench's shape while its view loads: header, sidebar, editor, questions. */
export default function FollowUpLoading() {
  return (
    <div aria-busy="true" data-layout="fill" className="flex min-h-0 flex-1 flex-col">
      <span className="sr-only">Loading</span>
      <HeaderSkeleton />
      <div className="flex min-h-0 flex-1">
        <div className="border-border w-10 shrink-0 border-r" />
        <SidebarSkeleton />
        <EditorSkeleton />
        <QuestionPanelSkeleton />
      </div>
    </div>
  );
}
