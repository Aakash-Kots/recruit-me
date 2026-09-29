import { Card, CardContent, CardHeader, CardTitle } from "@/shadcn-components/card";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Shaped like the document frame, the screen a revision opens on before any
// analysis or draft exists; its title is static, so it paints for real.
/** Placeholder shaped like the "Your resume" card, its page preview and the Analyse actions while the revision loads. */
export default function ResumeReviseLoading() {
  return (
    <div aria-busy="true" className="flex w-full flex-col gap-6">
      <span className="sr-only">Loading</span>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Your resume</CardTitle>
          <Skeleton aria-hidden className="h-4 w-96 max-w-full rounded-sm motion-reduce:animate-none" />
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="max-h-[70vh] overflow-hidden rounded-md border">
            <Skeleton aria-hidden className="aspect-[1/1.294] w-full rounded-none motion-reduce:animate-none" />
          </div>
          <div className="flex flex-wrap gap-2">
            <Skeleton aria-hidden className="h-9 w-28 rounded-full motion-reduce:animate-none" />
            <Skeleton aria-hidden className="h-9 w-48 rounded-md motion-reduce:animate-none" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
