"use client";
import { useRef, useState } from "react";
import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FileText, Info, Warning } from "@phosphor-icons/react";
import {
  confirmResumeUpload,
  requestResumeUpload,
} from "@/app/dashboard/actions";
import {
  RESUME_ACCEPTED_CONTENT_TYPES,
  RESUME_ACCEPTED_EXTENSIONS,
  RESUME_MAX_BYTES,
  RESUME_MAX_MEGABYTES,
  RESUME_PARSE_LIVE_STATUSES,
  RESUME_PARSE_STATUS_LABELS,
  RESUME_PARSE_STATUS_TONES,
} from "@/lib/constants/resume";
import { EmptyStatePlacement } from "@/lib/enums/empty-state";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { ResumeParseStatus } from "@/lib/enums/resume";
import { StatusTone } from "@/lib/enums/status";
import { pluralize } from "@/lib/helpers/common/pluralize";
import type { ResumeSummary } from "@/lib/types/resume";
import { Button } from "@/shadcn-components/button";
import { AlertBanner } from "@/shared-components/alert-banner";
import { EmptyState } from "@/shared-components/empty-state";
import { ListBox, ListBoxHeader, ListBoxRows } from "@/shared-components/list-box";
import { ListBoxDetailRow } from "@/shared-components/list-box-detail-row";
import { LiveDot } from "@/shared-components/live-dot";
import { LocalDateTime } from "@/shared-components/local-date-time";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";
import { StatusLabel } from "@/shared-components/status-label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ResumeCardProps = {
  resume: ResumeSummary | null;
};

type ResumeHeaderProps = {
  resume: ResumeSummary;
  uploadButton: ReactNode;
};

type ResumeBannersProps = {
  resume: ResumeSummary | null;
  isUploading: boolean;
  errorMessage: string | null;
};

type ResumeDetailsProps = {
  resume: ResumeSummary;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const UPLOAD_INTERRUPTED_MESSAGE = "The upload did not finish. Try again.";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ResumeHeader({ resume, uploadButton }: ResumeHeaderProps) {
  return (
    <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
        {RESUME_PARSE_LIVE_STATUSES.includes(resume.parseStatus) ? <LiveDot /> : null}
        <h2 className="max-w-full truncate font-mono text-sm font-semibold">
          {resume.originalFilename}
        </h2>
        <StatusLabel
          tone={RESUME_PARSE_STATUS_TONES[resume.parseStatus]}
          label={RESUME_PARSE_STATUS_LABELS[resume.parseStatus]}
        />
      </div>
      <div className="shrink-0">{uploadButton}</div>
    </ListBoxHeader>
  );
}

function ResumeBanners({ resume, isUploading, errorMessage }: ResumeBannersProps) {
  // parseError is deliberately not rendered: it carries model and extraction
  // failure text that means nothing to a candidate.
  const isParseFailed = resume?.parseStatus === ResumeParseStatus.Failed;
  const isPreviousResumeLive = resume !== null && !resume.isActive && !isUploading;

  if (!isParseFailed && !isPreviousResumeLive && errorMessage === null) return null;

  return (
    <div className="border-border flex flex-col gap-2 border-b p-4">
      {isParseFailed ? (
        <AlertBanner tone={StatusTone.Red} icon={Warning}>
          We could not read that document. Try uploading a text-based PDF.
        </AlertBanner>
      ) : null}
      {isPreviousResumeLive ? (
        <AlertBanner tone={StatusTone.Gray} icon={Info}>
          Your previous resume stays live on your profile until this one
          finishes parsing.
        </AlertBanner>
      ) : null}
      {errorMessage === null ? null : (
        <AlertBanner tone={StatusTone.Red} icon={Warning}>
          {errorMessage}
        </AlertBanner>
      )}
    </div>
  );
}

function ResumeDetails({ resume }: ResumeDetailsProps) {
  return (
    <ListBoxRows>
      {resume.parseStatus === ResumeParseStatus.Parsed ? (
        <ListBoxDetailRow label="Parsed">
          {pluralize(resume.experienceCount, "role")} ·{" "}
          {pluralize(resume.skillCount, "skill")} · {resume.educationCount}{" "}
          education
        </ListBoxDetailRow>
      ) : null}
      <ListBoxDetailRow label="Uploaded">
        <LocalDateTime value={resume.createdAt} />
      </ListBoxDetailRow>
    </ListBoxRows>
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
        setErrorMessage(UPLOAD_INTERRUPTED_MESSAGE);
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
    } catch {
      // A dropped connection or blocked storage host rejects rather than
      // returning a failed response, so it would otherwise fail silently.
      setErrorMessage(UPLOAD_INTERRUPTED_MESSAGE);
    } finally {
      setIsUploading(false);
    }
  }

  const openFilePicker = () => fileInputRef.current?.click();
  const uploadButton = resume ? (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="cursor-pointer"
      disabled={isUploading}
      onClick={openFilePicker}
    >
      <FileText weight="fill" />
      {isUploading ? "Uploading…" : "Replace resume"}
    </Button>
  ) : (
    <PrimaryCtaButton
      type="button"
      className="cursor-pointer"
      disabled={isUploading}
      onClick={openFilePicker}
    >
      <FileText weight="fill" />
      {isUploading ? "Uploading…" : "Upload resume"}
    </PrimaryCtaButton>
  );

  return (
    <ListBox>
      {resume ? (
        <ResumeHeader resume={resume} uploadButton={uploadButton} />
      ) : (
        <ListBoxHeader variant={ListBoxHeaderVariant.Title} title="Resume" />
      )}

      <ResumeBanners
        resume={resume}
        isUploading={isUploading}
        errorMessage={errorMessage}
      />

      {resume ? (
        <ResumeDetails resume={resume} />
      ) : (
        <EmptyState
          placement={EmptyStatePlacement.InBox}
          icon={FileText}
          title="Upload your resume"
          description="Turn your experience, skills, and education into a searchable profile."
          action={uploadButton}
        />
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept={RESUME_ACCEPTED_EXTENSIONS.join(",")}
        className="hidden"
        onChange={handleResumeFileSelected}
      />
    </ListBox>
  );
}
