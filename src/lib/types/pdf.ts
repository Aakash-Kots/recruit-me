// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** What a flat PDF viewer needs to render a stored document and keep it alive. */
export type PdfDocumentViewProps = {
  sourceUrl: string;
  /** Accessible name for the document, since the pages render as canvases. */
  label: string;
  /** Pages the extractor counted, so the skeleton reserves the right height. */
  pageCount: number | null;
  /** Re-signs an expired URL; returns null when the document is gone. */
  onRefreshSourceUrl: () => Promise<string | null>;
};
