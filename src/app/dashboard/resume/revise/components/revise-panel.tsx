import Link from "next/link";
import { ArrowLeft } from "@phosphor-icons/react/ssr";
import { RevisionFlow } from "@/app/dashboard/resume/revise/components/revision-flow";
import {
  RESUME_PDF_CONTENT_TYPE,
  RESUME_SIGNED_URL_TTL_SECONDS,
} from "@/lib/constants/resume";
import { AppRoute } from "@/lib/enums/routes";
import {
  ResumeDocumentKind,
  ResumeRevisionPhase,
} from "@/lib/enums/resume-revision";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type { ResumeRevisionDocument } from "@/lib/types/resume-revision";
import { requireUser } from "@/server/auth";
import type {
  ResumeEducation,
  ResumeExperience,
  ResumeSkill,
} from "@/server/db/types";
import { createSignedUrl } from "@/server/storage";
import { findActiveResume } from "@/server/services/resume/find-active-resume";
import { findResumeEducation } from "@/server/services/resume/find-resume-education";
import { findResumeExperiences } from "@/server/services/resume/find-resume-experiences";
import { findResumeSkills } from "@/server/services/resume/find-resume-skills";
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
/* Types */
// /////////////////////////////////////////////

type SeedDraftInput = {
  experiences: ResumeExperience[];
  skills: ResumeSkill[];
  education: ResumeEducation[];
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Render a stored date column as the "YYYY-MM-DD" string the draft form edits. */
function toDraftDate(value: Date | null): string | null {
  return value?.toISOString().slice(0, 10) ?? null;
}

/** Seed the editable draft from the live resume rows, keeping each row's id. */
function seedDraft(input: SeedDraftInput): ResumeRevisionDraft {
  return {
    experiences: input.experiences.map((experience) => ({
      sourceExperienceId: experience.id,
      companyName: experience.companyName,
      title: experience.title,
      startedOn: toDraftDate(experience.startedOn),
      endedOn: toDraftDate(experience.endedOn),
      isCurrent: experience.isCurrent,
      description: experience.description,
    })),
    skills: input.skills.map((skill) => ({ name: skill.name })),
    education: input.education.map((entry) => ({
      institution: entry.institution,
      credential: entry.credential,
      fieldOfStudy: entry.fieldOfStudy,
      startedOn: toDraftDate(entry.startedOn),
      endedOn: toDraftDate(entry.endedOn),
    })),
  };
}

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
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        <NoResumeState />
      </div>
    );
  }

  const [experiences, skills, education, revision, signedUrl] =
    await Promise.all([
      findResumeExperiences({ resumeId: activeResume.id }),
      findResumeSkills({ resumeId: activeResume.id }),
      findResumeEducation({ resumeId: activeResume.id }),
      findResumeRevision({ userId: user.id }),
      activeResume.contentType === RESUME_PDF_CONTENT_TYPE
        ? createSignedUrl(activeResume.storageKey, RESUME_SIGNED_URL_TTL_SECONDS)
        : Promise.resolve(null),
    ]);

  const initialDraft =
    revision?.draftPayload ?? seedDraft({ experiences, skills, education });

  const document: ResumeRevisionDocument =
    signedUrl !== null
      ? { kind: ResumeDocumentKind.Pdf, signedUrl }
      : {
          kind: ResumeDocumentKind.Docx,
          filename: activeResume.originalFilename,
          experienceCount: experiences.length,
          skillCount: skills.length,
          educationCount: education.length,
        };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <RevisionFlow
        revisionId={revision?.id ?? null}
        initialPhase={
          revision?.analysis
            ? ResumeRevisionPhase.Suggested
            : ResumeRevisionPhase.Viewing
        }
        analysis={revision?.analysis ?? null}
        initialDraft={initialDraft}
        document={document}
      />
    </div>
  );
}
