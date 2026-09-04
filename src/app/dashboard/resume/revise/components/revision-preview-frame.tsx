"use client";
import { ArrowLeft, CheckCircle, CircleNotch } from "@phosphor-icons/react";
import { Button } from "@/shadcn-components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";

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
            <iframe
              src={previewUrl}
              title="Resume preview"
              className="aspect-[1/1.294] w-full"
            />
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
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
          </Button>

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
