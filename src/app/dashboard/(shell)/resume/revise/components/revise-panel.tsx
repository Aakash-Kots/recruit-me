import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react/ssr";
import { RevisionFlow } from "@/app/dashboard/(shell)/resume/revise/components/revision-flow";
import {
  RESUME_PDF_CONTENT_TYPE,
  RESUME_SIGNED_URL_TTL_SECONDS,
} from "@/lib/constants/resume";
import { AppRoute } from "@/lib/enums/routes";
import {
  ResumeDocumentKind,
  ResumeRevisionPhase,
} from "@/lib/enums/resume-revision";
import { seedRevisionDraft } from "@/lib/helpers/resume-revision/seed-revision-draft";
import type { ResumeRevisionDocument } from "@/lib/types/resume-revision";
import { requireUser } from "@/server/auth";
import { createSignedUrl } from "@/server/storage";
import { findActiveResume } from "@/server/services/resume/find-active-resume";
import { findResumeCertifications } from "@/server/services/resume/find-resume-certifications";
import { findResumeEducation } from "@/server/services/resume/find-resume-education";
import { findResumeExperiences } from "@/server/services/resume/find-resume-experiences";
import { findResumeLinks } from "@/server/services/resume/find-resume-links";
import { findResumeProjects } from "@/server/services/resume/find-resume-projects";
import { findResumeSkills } from "@/server/services/resume/find-resume-skills";
import { buildRevisionHeader } from "@/server/services/resume-revision/build-revision-header";
import { findResumeRevision } from "@/server/services/resume-revision/find-resume-revision";
import { Button } from "@/shadcn-components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

/** Shown when there is no active parsed resume to revise yet. */
function NoResumeState() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Nothing to revise yet</CardTitle>
        <CardDescription>
          Upload a resume and let it finish parsing, then come back to analyse
          and improve your profile.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button asChild variant="outline" className="w-fit cursor-pointer">
          <Link href={AppRoute.Resume}>
            <ArrowLeft weight="bold" />
            Back to resume
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Load the active resume and its draft, then hand the flow off to the client. */
export async function RevisePanel() {
  const user = await requireUser();
  const activeResume = await findActiveResume({ userId: user.id });

  if (!activeResume) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
        <NoResumeState />
      </div>
    );
  }

  const [
    experiences,
    skills,
    education,
    projects,
    certifications,
    links,
    revision,
    header,
    signedUrl,
  ] = await Promise.all([
      findResumeExperiences({ resumeId: activeResume.id }),
      findResumeSkills({ resumeId: activeResume.id }),
      findResumeEducation({ resumeId: activeResume.id }),
      findResumeProjects({ resumeId: activeResume.id }),
      findResumeCertifications({ resumeId: activeResume.id }),
      findResumeLinks({ resumeId: activeResume.id }),
      findResumeRevision({ userId: user.id }),
      buildRevisionHeader({
        userId: user.id,
        name: user.name,
        email: user.email,
      }),
      activeResume.contentType === RESUME_PDF_CONTENT_TYPE
        ? createSignedUrl(activeResume.storageKey, RESUME_SIGNED_URL_TTL_SECONDS)
        : Promise.resolve(null),
    ]);

  const initialDraft =
    revision?.draftPayload ??
    seedRevisionDraft({
      summary: activeResume.summaryText,
      experiences,
      skills,
      education,
      projects,
      certifications,
      links,
    });

  const document: ResumeRevisionDocument =
    signedUrl !== null
      ? {
          kind: ResumeDocumentKind.Pdf,
          signedUrl,
          pageCount: activeResume.pageCount,
        }
      : {
          kind: ResumeDocumentKind.Docx,
          filename: activeResume.originalFilename,
          experienceCount: experiences.length,
          skillCount: skills.length,
          educationCount: education.length,
        };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <RevisionFlow
        revisionId={revision?.id ?? null}
        // A saved draft with no analysis still belongs on the document: the work
        // is already there to read, and Analyse is reachable from Reviewing too.
        initialPhase={
          revision?.analysis || revision?.draftPayload
            ? ResumeRevisionPhase.Reviewing
            : ResumeRevisionPhase.Viewing
        }
        analysis={revision?.analysis ?? null}
        initialDraft={initialDraft}
        header={header}
        document={document}
      />
    </div>
  );
}
