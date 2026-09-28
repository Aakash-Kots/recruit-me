"use client";

import { DownloadSimple, FileDoc, FileText, Warning } from "@phosphor-icons/react";
import { useState } from "react";
import { signCandidateResumeUrl } from "@/app/org/[orgSlug]/actions";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { ResumeFileFormat } from "@/lib/enums/resume";
import type { CandidatePersonResume } from "@/lib/types/candidates";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shadcn-components/dialog";
import { Skeleton } from "@/shadcn-components/skeleton";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { PdfDocumentView } from "@/shared-components/pdf-document-view";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CandidateResumeDialogProps = {
  organizationId: string;
  candidateProfileId: string;
  candidateName: string;
  resume: CandidatePersonResume;
};

type ResumeDialogBodyProps = {
  sourceUrl: string | null;
  errorMessage: string | null;
  candidateName: string;
  resume: CandidatePersonResume;
  onRefreshSourceUrl: () => Promise<string | null>;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Word documents cannot render inline, so the dialog offers the file instead.
function ResumeDialogBody({
  sourceUrl,
  errorMessage,
  candidateName,
  resume,
  onRefreshSourceUrl,
}: ResumeDialogBodyProps) {
  if (errorMessage !== null) {
    return (
      <Alert variant="destructive">
        <Warning />
        <AlertDescription>{errorMessage}</AlertDescription>
      </Alert>
    );
  }
  if (sourceUrl === null) {
    return <Skeleton className="aspect-[1/1.294] w-full rounded-md motion-reduce:animate-none" />;
  }
  if (resume.format === ResumeFileFormat.Pdf) {
    return (
      <PdfDocumentView
        sourceUrl={sourceUrl}
        label={`${candidateName}'s resume`}
        pageCount={resume.pageCount}
        onRefreshSourceUrl={onRefreshSourceUrl}
      />
    );
  }

  return (
    <div className="bg-muted/40 flex flex-col items-center justify-center gap-3 rounded-md border p-10 text-center">
      <FileDoc weight="fill" aria-hidden className="text-muted-foreground size-10" />
      <p className="truncate font-mono text-sm">{resume.filename}</p>
      <p className="text-muted-foreground text-sm">
        Word documents cannot be previewed in the browser.
      </p>
      <Button asChild variant="outline" className="cursor-pointer">
        <a href={sourceUrl} download={resume.filename} target="_blank" rel="noreferrer">
          <DownloadSimple aria-hidden />
          Download
        </a>
      </Button>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The URL is signed each time the dialog opens, so its short life starts when
// someone looks rather than when the page loaded.
/** A button that opens the candidate's active resume in a dialog. */
export function CandidateResumeDialog({
  organizationId,
  candidateProfileId,
  candidateName,
  resume,
}: CandidateResumeDialogProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function readSignedResumeUrl(): Promise<string | null> {
    const result = await signCandidateResumeUrl({ organizationId, candidateProfileId });
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return null;
    }
    return result.data.signedUrl;
  }

  async function handleOpenChange(open: boolean) {
    setIsOpen(open);
    setSourceUrl(null);
    setErrorMessage(null);
    if (!open) return;

    setSourceUrl(await readSignedResumeUrl());
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <GlassIconButton variant={GlassIconButtonVariant.Secondary} label="Resume">
          <FileText aria-hidden />
        </GlassIconButton>
      </DialogTrigger>

      <DialogContent className="flex max-h-[85vh] flex-col gap-4 sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>{candidateName}&apos;s resume</DialogTitle>
          <DialogDescription className="font-mono text-xs">{resume.filename}</DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto rounded-md border">
          <ResumeDialogBody
            sourceUrl={sourceUrl}
            errorMessage={errorMessage}
            candidateName={candidateName}
            resume={resume}
            onRefreshSourceUrl={readSignedResumeUrl}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
