"use client";
import { FileDoc, PencilSimple, Sparkle } from "@phosphor-icons/react";
import { refreshResumeDocumentUrl } from "@/app/dashboard/actions";
import { RevisionAnalyseOverlay } from "@/app/dashboard/(shell)/resume/revise/components/revision-analyse-overlay";
import { ResumeDocumentKind } from "@/lib/enums/resume-revision";
import type { ResumeRevisionDocument } from "@/lib/types/resume-revision";
import { Button } from "@/shadcn-components/button";
import { PdfDocumentView } from "@/shared-components/pdf-document-view";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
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

type RevisionDocumentFrameProps = {
  document: ResumeRevisionDocument;
  isAnalysing: boolean;
  onAnalyse: () => void;
  onSkipToReview: () => void;
};

type DocxFacsimileProps = {
  filename: string;
  experienceCount: number;
  skillCount: number;
  educationCount: number;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Mint a fresh signature when the viewer finds the first one has expired. */
async function readRefreshedResumeUrl(): Promise<string | null> {
  const result = await refreshResumeDocumentUrl({});
  return result.ok ? result.data.signedUrl : null;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** Word documents cannot render inline, so a labelled stand-in stands for them. */
function DocxFacsimile({
  filename,
  experienceCount,
  skillCount,
  educationCount,
}: DocxFacsimileProps) {
  return (
    <div className="bg-muted/40 flex aspect-[1/1.294] w-full flex-col items-center justify-center gap-3 rounded-md border p-6 text-center">
      <FileDoc weight="fill" className="text-muted-foreground size-10" />
      <p className="truncate font-mono text-sm">{filename}</p>
      <p className="text-muted-foreground text-sm">
        {experienceCount} roles · {skillCount} skills · {educationCount}{" "}
        education
      </p>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The candidate's current resume, centered, with the primary Analyse action. */
export function RevisionDocumentFrame({
  document,
  isAnalysing,
  onAnalyse,
  onSkipToReview,
}: RevisionDocumentFrameProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Your resume</CardTitle>
        <CardDescription>
          Let an analysis read your resume and suggest concrete improvements you
          can make right here.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {/* Three levels so the overlay pins while the pages scroll behind it. */}
        <div className="relative overflow-hidden rounded-md border">
          <div className="max-h-[70vh] overflow-y-auto">
            {document.kind === ResumeDocumentKind.Pdf ? (
              <PdfDocumentView
                sourceUrl={document.signedUrl}
                label="Your resume"
                pageCount={document.pageCount}
                onRefreshSourceUrl={readRefreshedResumeUrl}
              />
            ) : (
              <DocxFacsimile
                filename={document.filename}
                experienceCount={document.experienceCount}
                skillCount={document.skillCount}
                educationCount={document.educationCount}
              />
            )}
          </div>

          {isAnalysing ? <RevisionAnalyseOverlay /> : null}
        </div>

        <div className="flex flex-wrap gap-2">
          <PrimaryCtaButton
            type="button"
            className="w-fit cursor-pointer"
            disabled={isAnalysing}
            onClick={onAnalyse}
          >
            <Sparkle weight="fill" />
            {isAnalysing ? "Analysing…" : "Analyse"}
          </PrimaryCtaButton>

          <Button
            type="button"
            variant="outline"
            className="w-fit cursor-pointer"
            disabled={isAnalysing}
            onClick={onSkipToReview}
          >
            <PencilSimple weight="bold" />
            Edit without analysing
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
