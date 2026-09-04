"use client";
import { type ReactNode, useRef } from "react";
import { useElementSize } from "@/hooks/use-element-size";
import {
  RESUME_DOCUMENT_COLORS,
  RESUME_DOCUMENT_LAYOUT,
} from "@/lib/constants/resume-document";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionDocumentPageProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CONTENT_PAGE_HEIGHT =
  RESUME_DOCUMENT_LAYOUT.pageHeight - RESUME_DOCUMENT_LAYOUT.paddingVertical * 2;

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// One continuous sheet with page-break rules rather than measured page-fill:
// greedy pagination would re-layout on every keystroke and still only guess,
// because the browser breaks lines differently from the PDF renderer.
/**
 * The A4 sheet the resume is typeset onto, scaled to its container in document
 * points so one CSS pixel is one PDF point and the marks land where the ink is.
 */
export function RevisionDocumentPage({ children }: RevisionDocumentPageProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const containerSize = useElementSize(containerRef);
  const contentSize = useElementSize(contentRef);

  const scale =
    containerSize === null
      ? 1
      : containerSize.width / RESUME_DOCUMENT_LAYOUT.pageWidth;
  const breakCount =
    contentSize === null
      ? 0
      : Math.max(0, Math.ceil(contentSize.height / CONTENT_PAGE_HEIGHT) - 1);

  return (
    <div ref={containerRef} className="min-w-0">
      <div
        style={{
          zoom: scale,
          width: RESUME_DOCUMENT_LAYOUT.pageWidth,
          minHeight: RESUME_DOCUMENT_LAYOUT.pageHeight,
          paddingBlock: RESUME_DOCUMENT_LAYOUT.paddingVertical,
          paddingInline: RESUME_DOCUMENT_LAYOUT.paddingHorizontal,
          fontSize: RESUME_DOCUMENT_LAYOUT.bodyFontSize,
          lineHeight: RESUME_DOCUMENT_LAYOUT.lineHeight,
          color: RESUME_DOCUMENT_COLORS.body,
          fontFamily: "Helvetica, Arial, sans-serif",
        }}
        className="bg-card relative rounded-md border shadow-sm"
      >
        <div ref={contentRef} className="relative">
          {children}

          {Array.from({ length: breakCount }, (_, index) => (
            <div
              key={index}
              aria-hidden
              className="border-border pointer-events-none absolute border-t border-dashed"
              style={{
                top: CONTENT_PAGE_HEIGHT * (index + 1),
                left: -RESUME_DOCUMENT_LAYOUT.paddingHorizontal,
                right: -RESUME_DOCUMENT_LAYOUT.paddingHorizontal,
              }}
            >
              <span
                className="text-muted-foreground absolute right-2"
                style={{
                  top: 2,
                  fontSize: RESUME_DOCUMENT_LAYOUT.contactFontSize,
                }}
              >
                Page {index + 2}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
