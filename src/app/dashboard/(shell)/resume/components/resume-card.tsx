"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Warning } from "@phosphor-icons/react";
import {
  confirmResumeUpload,
  requestResumeUpload,
} from "@/app/dashboard/actions";
import {
  RESUME_ACCEPTED_CONTENT_TYPES,
  RESUME_ACCEPTED_EXTENSIONS,
  RESUME_MAX_BYTES,
  RESUME_MAX_MEGABYTES,
  RESUME_PARSE_STATUS_LABELS,
} from "@/lib/constants/resume";
import { ResumeParseStatus } from "@/lib/enums/resume";
import type { ResumeSummary } from "@/lib/types/resume";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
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

type ResumeCardProps = {
  resume: ResumeSummary | null;
};

type ResumeDetailsProps = {
  resume: ResumeSummary;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ResumeDetails({ resume }: ResumeDetailsProps) {
  return (
    <dl className="flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between gap-4">
        <dt className="text-muted-foreground">File</dt>
        <dd className="truncate font-mono">{resume.originalFilename}</dd>
      </div>

      <div className="flex items-center justify-between gap-4">
        <dt className="text-muted-foreground">Status</dt>
        <dd>{RESUME_PARSE_STATUS_LABELS[resume.parseStatus]}</dd>
      </div>

      {resume.parseStatus === ResumeParseStatus.Parsed ? (
        <div className="flex items-center justify-between gap-4">
          <dt className="text-muted-foreground">Parsed</dt>
          <dd>
            {resume.experienceCount} roles · {resume.skillCount} skills ·{" "}
            {resume.educationCount} education
          </dd>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-4">
        <dt className="text-muted-foreground">Uploaded</dt>
        <dd>
          {/* An ISO slice, not a locale format: the server's timezone is not the
              reader's, and the mismatch would hydrate inconsistently. */}
          <time dateTime={resume.createdAt.toISOString()}>
            {resume.createdAt.toISOString().slice(0, 10)}
          </time>
        </dd>
      </div>
    </dl>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The candidate's latest resume, and the control that replaces it. */
export function ResumeCard({ resume }: ResumeCardProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  async function handleResumeFileSelected(
    event: React.ChangeEvent<HTMLInputElement>,
  ) {
    const file = event.target.files?.[0];
    // Cleared immediately so re-picking the same file fires another change.
    event.target.value = "";
    if (!file) return;

    setErrorMessage(null);
    if (file.size > RESUME_MAX_BYTES) {
      setErrorMessage(`Resumes must be under ${RESUME_MAX_MEGABYTES} MB.`);
      return;
    }
    if (!RESUME_ACCEPTED_CONTENT_TYPES.includes(file.type)) {
      setErrorMessage("Upload a PDF or Word document.");
      return;
    }

    setIsUploading(true);
    try {
      const ticket = await requestResumeUpload({
        originalFilename: file.name,
        contentType: file.type,
        byteSize: file.size,
      });
      if (!ticket.ok) {
        setErrorMessage(ticket.error.message);
        return;
      }

      // Straight to storage: routing bytes through a server action would put
      // every upload under the platform's request body limit.
      const uploaded = await fetch(ticket.data.uploadUrl, {
        method: "PUT",
        body: file,
        headers: { "content-type": file.type },
      });
      if (!uploaded.ok) {
        setErrorMessage("The upload did not finish. Try again.");
        return;
      }

      const confirmed = await confirmResumeUpload({
        resumeId: ticket.data.resumeId,
      });
      if (!confirmed.ok) {
        setErrorMessage(confirmed.error.message);
        return;
      }

      router.refresh();
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Resume</CardTitle>
        <CardDescription>
          {resume
            ? "Your experience, skills, and education, read from this document."
            : "Upload a resume to turn your experience into a searchable profile."}
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        {resume ? <ResumeDetails resume={resume} /> : null}

        {/* parseError is deliberately not rendered: it carries model and
            extraction failure text that means nothing to a candidate. */}
        {resume?.parseStatus === ResumeParseStatus.Failed ? (
          <Alert variant="destructive">
            <Warning weight="fill" />
            <AlertDescription>
              We could not read that document. Try uploading a text-based PDF.
            </AlertDescription>
          </Alert>
        ) : null}

        {resume && !resume.isActive && !isUploading ? (
          <p className="text-muted-foreground text-sm">
            Your previous resume stays live on your profile until this one
            finishes parsing.
          </p>
        ) : null}

        {errorMessage ? (
          <Alert variant="destructive">
            <Warning weight="fill" />
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        <input
          ref={fileInputRef}
          type="file"
          accept={RESUME_ACCEPTED_EXTENSIONS.join(",")}
          className="hidden"
          onChange={handleResumeFileSelected}
        />
        <Button
          type="button"
          variant={resume ? "outline" : "default"}
          className="w-fit cursor-pointer"
          disabled={isUploading}
          onClick={() => fileInputRef.current?.click()}
        >
          <FileText weight="fill" />
          {isUploading
            ? "Uploading…"
            : resume
              ? "Replace resume"
              : "Upload resume"}
        </Button>
      </CardContent>
    </Card>
  );
}
