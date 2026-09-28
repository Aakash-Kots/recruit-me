"use client";
import { ArrowLeft, CheckCircle, CircleNotch } from "@phosphor-icons/react";
import { refreshRevisionPreviewUrl } from "@/app/dashboard/actions";
import { Button } from "@/shadcn-components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";
import { PdfDocumentView } from "@/shared-components/pdf-document-view";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionPreviewFrameProps = {
  /** Null while the render is still in flight, so the frame shows its spinner. */
  previewUrl: string | null;
  isApplying: boolean;
  onApply: () => void;
  onBack: () => void;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Mint a fresh signature when the viewer finds the first one has expired. */
async function readRefreshedPreviewUrl(): Promise<string | null> {
  const result = await refreshRevisionPreviewUrl({});
  return result.ok ? result.data.previewUrl : null;
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The regenerated resume PDF, and the control that makes it the live one. */
export function RevisionPreviewFrame({
  previewUrl,
  isApplying,
  onApply,
  onBack,
}: RevisionPreviewFrameProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Preview</CardTitle>
        <CardDescription>
          This is how your resume will look. Set it as current to replace your
          live resume and re-check your claims.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="overflow-hidden rounded-md border">
          {previewUrl === null ? (
            <div className="text-muted-foreground flex aspect-[1/1.294] w-full flex-col items-center justify-center gap-2">
              <CircleNotch weight="bold" className="size-5 animate-spin" />
              <p className="text-sm">Rendering your preview…</p>
            </div>
          ) : (
            <div className="max-h-[70vh] overflow-y-auto">
              <PdfDocumentView
                sourceUrl={previewUrl}
                label="Resume preview"
                // A freshly rendered draft has no extraction diagnostics yet, so
                // the page count is only known once pdf.js has opened it.
                pageCount={null}
                onRefreshSourceUrl={readRefreshedPreviewUrl}
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <PrimaryCtaButton
            type="button"
            className="w-fit cursor-pointer"
            disabled={previewUrl === null || isApplying}
            onClick={onApply}
          >
            {isApplying ? (
              <CircleNotch weight="bold" className="animate-spin" />
            ) : (
              <CheckCircle weight="fill" />
            )}
            {isApplying ? "Setting as current…" : "Set as current"}
          </PrimaryCtaButton>

          <Button
            type="button"
            variant="outline"
            className="w-fit cursor-pointer"
            disabled={isApplying}
            onClick={onBack}
          >
            <ArrowLeft weight="bold" />
            Back to editing
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
