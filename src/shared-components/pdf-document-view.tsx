"use client";
import dynamic from "next/dynamic";
import type { PdfDocumentViewProps } from "@/lib/types/pdf";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Not a pass-through wrapper: it carries the SSR-exclusion policy and keeps
// pdf.js out of every route's initial chunk, from one place rather than each.
const PdfPageStack = dynamic(
  () =>
    import("@/shared-components/pdf-page-stack").then(
      (module) => module.PdfPageStack,
    ),
  {
    ssr: false,
    loading: () => <Skeleton className="w-full rounded-none aspect-[1/1.294]" />,
  },
);

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** A PDF rendered flat, loaded only in the browser and only when shown. */
export function PdfDocumentView(props: PdfDocumentViewProps) {
  return <PdfPageStack {...props} />;
}
