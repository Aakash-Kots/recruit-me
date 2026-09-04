"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/TextLayer.css";
import "react-pdf/dist/Page/AnnotationLayer.css";
import { WarningCircle } from "@phosphor-icons/react";
import { useElementSize } from "@/hooks/use-element-size";
import type { PdfDocumentViewProps } from "@/lib/types/pdf";
import { Skeleton } from "@/shadcn-components/skeleton";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PdfPageSkeletonsProps = {
  count: number;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// `react-pdf` reads PDFs in the browser; `@react-pdf/renderer`, also a
// dependency here, writes them on the server. Unrelated libraries, close names.

// The worker must be configured in the module that renders <Document>: split
// across files, react-pdf's own default can execute last and win.
pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";

// Reference-stable by construction: <Document> compares options by identity, so
// an inline literal would tear the document down and refetch it every render.
const PDF_OPTIONS = {
  cMapUrl: "/pdfjs/cmaps/",
  cMapPacked: true,
  standardFontDataUrl: "/pdfjs/standard_fonts/",
  wasmUrl: "/pdfjs/wasm/",
} as const;

/** A resume page at 3× on a retina display is already ~7 megapixels of canvas. */
const MAX_DEVICE_PIXEL_RATIO = 2;

const A4_ASPECT_RATIO = "1 / 1.294";

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/**
 * Read the whole document once so pdf.js works from memory. Signed URLs expire
 * in minutes and pdf.js issues range requests for the life of a document, so
 * streaming from the URL would fail long after the page looked fine.
 */
async function readPdfBytes(url: string): Promise<ArrayBuffer | null> {
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    return await response.arrayBuffer();
  } catch {
    return null;
  }
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** Page-shaped placeholders, so the scroller does not collapse then jump. */
function PdfPageSkeletons({ count }: PdfPageSkeletonsProps) {
  return Array.from({ length: count }, (_, index) => (
    <Skeleton
      key={index}
      className="w-full rounded-none"
      style={{ aspectRatio: A4_ASPECT_RATIO }}
    />
  ));
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/**
 * A PDF as a flat stack of pages: no viewer chrome, no thumbnail sidebar, just
 * the document scrolling in the page it was placed in.
 */
export function PdfPageStack({
  sourceUrl,
  label,
  pageCount,
  onRefreshSourceUrl,
}: PdfDocumentViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const containerSize = useElementSize(containerRef);

  const [documentBytes, setDocumentBytes] = useState<ArrayBuffer | null>(null);
  const [loadedPageCount, setLoadedPageCount] = useState<number | null>(null);
  const [isBroken, setIsBroken] = useState(false);

  // Held in a ref so a caller passing an inline callback cannot restart the
  // fetch on every render, which with a fetch-per-load would never settle.
  const refreshRef = useRef(onRefreshSourceUrl);
  useEffect(() => {
    refreshRef.current = onRefreshSourceUrl;
  });

  // The external system is the network: the bytes are not derivable from props.
  useEffect(() => {
    let isCurrent = true;
    setDocumentBytes(null);
    setLoadedPageCount(null);
    setIsBroken(false);

    async function load() {
      const bytes = await readPdfBytes(sourceUrl);
      if (!isCurrent) return;
      if (bytes !== null) {
        setDocumentBytes(bytes);
        return;
      }

      // One retry, because the only expected failure is an expired signature.
      const refreshedUrl = await refreshRef.current();
      const refreshedBytes =
        refreshedUrl === null ? null : await readPdfBytes(refreshedUrl);
      if (!isCurrent) return;
      if (refreshedBytes === null) {
        setIsBroken(true);
        return;
      }
      setDocumentBytes(refreshedBytes);
    }

    void load();
    return () => {
      isCurrent = false;
    };
  }, [sourceUrl]);

  const file = useMemo(
    () => (documentBytes === null ? null : { data: documentBytes }),
    [documentBytes],
  );

  const skeletonCount = loadedPageCount ?? pageCount ?? 1;
  const width = containerSize?.width ?? null;

  if (isBroken) {
    return (
      <div className="text-muted-foreground flex flex-col items-center justify-center gap-2 p-8 text-center">
        <WarningCircle weight="bold" className="size-5" />
        <p className="text-sm">We couldn&apos;t open this document.</p>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="flex flex-col gap-4">
      {file === null ? (
        <PdfPageSkeletons count={skeletonCount} />
      ) : (
        <Document
          file={file}
          options={PDF_OPTIONS}
          loading={<PdfPageSkeletons count={skeletonCount} />}
          error={null}
          noData={null}
          onLoadSuccess={(loaded) => setLoadedPageCount(loaded.numPages)}
          onLoadError={() => setIsBroken(true)}
          className="flex flex-col gap-4"
        >
          {width === null ? (
            <PdfPageSkeletons count={skeletonCount} />
          ) : (
            Array.from({ length: loadedPageCount ?? skeletonCount }, (_, index) => (
              <Page
                key={index}
                pageNumber={index + 1}
                width={width}
                // window is safe: this module is only ever loaded with SSR off.
                devicePixelRatio={Math.min(
                  window.devicePixelRatio,
                  MAX_DEVICE_PIXEL_RATIO,
                )}
                aria-label={`${label}, page ${index + 1}`}
                loading={<PdfPageSkeletons count={1} />}
              />
            ))
          )}
        </Document>
      )}
    </div>
  );
}
