import { cp, mkdir, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type PdfAsset = {
  source: string;
  destination: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const PDFJS_ROOT = "node_modules/pdfjs-dist";

const PUBLIC_ROOT = "public/pdfjs";

// The worker is a second entry point pdf.js loads by URL at runtime, and cmaps,
// standard fonts and wasm decoders are fetched lazily per document.
const PDF_ASSETS: PdfAsset[] = [
  { source: "build/pdf.worker.min.mjs", destination: "pdf.worker.min.mjs" },
  { source: "cmaps", destination: "cmaps" },
  { source: "standard_fonts", destination: "standard_fonts" },
  { source: "wasm", destination: "wasm" },
];

// /////////////////////////////////////////////
/* Script */
// /////////////////////////////////////////////

await rm(PUBLIC_ROOT, { recursive: true, force: true });

for (const asset of PDF_ASSETS) {
  const destination = join(PUBLIC_ROOT, asset.destination);
  await mkdir(dirname(destination), { recursive: true });
  await cp(join(PDFJS_ROOT, asset.source), destination, { recursive: true });
}

console.log(`Copied ${PDF_ASSETS.length} pdf.js assets into ${PUBLIC_ROOT}`);
