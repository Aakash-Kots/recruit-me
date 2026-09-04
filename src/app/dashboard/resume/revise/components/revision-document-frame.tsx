"use client";
import { FileDoc, Sparkle } from "@phosphor-icons/react";
import { RevisionAnalyseOverlay } from "@/app/dashboard/resume/revise/components/revision-analyse-overlay";
import { ResumeDocumentKind } from "@/lib/enums/resume-revision";
import type { ResumeRevisionDocument } from "@/lib/types/resume-revision";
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

type RevisionDocumentFrameProps = {
  document: ResumeRevisionDocument;
  isAnalysing: boolean;
  onAnalyse: () => void;
};

type DocxFacsimileProps = {
  filename: string;
  experienceCount: number;
  skillCount: number;
  educationCount: number;
};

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
        <div className="relative overflow-hidden rounded-md border">
          {document.kind === ResumeDocumentKind.Pdf ? (
            <iframe
              src={document.signedUrl}
              title="Your resume"
              className="aspect-[1/1.294] w-full"
            />
          ) : (
            <DocxFacsimile
              filename={document.filename}
              experienceCount={document.experienceCount}
              skillCount={document.skillCount}
              educationCount={document.educationCount}
            />
          )}

          {isAnalysing ? <RevisionAnalyseOverlay /> : null}
        </div>

        <Button
          type="button"
          className="w-fit cursor-pointer"
          disabled={isAnalysing}
          onClick={onAnalyse}
        >
          <Sparkle weight="fill" />
          {isAnalysing ? "Analysing…" : "Analyse"}
        </Button>
      </CardContent>
    </Card>
  );
}
