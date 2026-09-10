"use client";
import { CaretDown } from "@phosphor-icons/react";
import { RevisionCertificationFields } from "@/app/dashboard/(shell)/resume/revise/components/revision-certification-fields";
import { RevisionEducationFields } from "@/app/dashboard/(shell)/resume/revise/components/revision-education-fields";
import { RevisionExperienceFields } from "@/app/dashboard/(shell)/resume/revise/components/revision-experience-fields";
import { RevisionLinkFields } from "@/app/dashboard/(shell)/resume/revise/components/revision-link-fields";
import { RevisionProjectFields } from "@/app/dashboard/(shell)/resume/revise/components/revision-project-fields";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeRevisionDraftCertification,
  ResumeRevisionDraftEducation,
  ResumeRevisionDraftExperience,
  ResumeRevisionDraftLink,
  ResumeRevisionDraftProject,
} from "@/lib/types/resume-revision";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionStructurePanelProps = {
  draft: ResumeRevisionDraft;
  onChangeDraft: (draft: ResumeRevisionDraft) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const BLANK_EXPERIENCE: ResumeRevisionDraftExperience = {
  sourceExperienceId: null,
  companyName: "",
  title: "",
  startedOn: null,
  endedOn: null,
  isCurrent: false,
  description: null,
};

const BLANK_EDUCATION: ResumeRevisionDraftEducation = {
  institution: "",
  credential: null,
  fieldOfStudy: null,
  startedOn: null,
  endedOn: null,
};

const BLANK_PROJECT: ResumeRevisionDraftProject = {
  name: "",
  description: null,
  url: null,
  startedOn: null,
  endedOn: null,
};

const BLANK_CERTIFICATION: ResumeRevisionDraftCertification = {
  name: "",
  issuer: null,
  issuedOn: null,
  credentialUrl: null,
};

const BLANK_LINK: ResumeRevisionDraftLink = {
  label: "",
  url: "",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Everything a document surface cannot express: adding and removing entries,
// the current-role toggle, and partial dates that need their own validation.
/** The structural editor that sits under the document, collapsed by default. */
export function RevisionStructurePanel({
  draft,
  onChangeDraft,
}: RevisionStructurePanelProps) {
  return (
    <details className="bg-card group rounded-md border">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 p-4 text-sm font-medium">
        Entries and dates
        <CaretDown
          weight="bold"
          className="transition-transform group-open:rotate-180"
        />
      </summary>

      <div className="flex flex-col gap-6 border-t p-4">
        <p className="text-muted-foreground text-sm">
          Titles, companies and prose are edited on the resume itself — click any
          line to change it.
        </p>

        <RevisionExperienceFields
          experiences={draft.experiences}
          onChange={(index, patch) =>
            onChangeDraft({
              ...draft,
              experiences: draft.experiences.map((experience, position) =>
                position === index ? { ...experience, ...patch } : experience,
              ),
            })
          }
          onAdd={() =>
            onChangeDraft({
              ...draft,
              experiences: [...draft.experiences, BLANK_EXPERIENCE],
            })
          }
          onRemove={(index) =>
            onChangeDraft({
              ...draft,
              experiences: draft.experiences.filter(
                (_, position) => position !== index,
              ),
            })
          }
        />

        <RevisionProjectFields
          projects={draft.projects}
          onChange={(index, patch) =>
            onChangeDraft({
              ...draft,
              projects: draft.projects.map((project, position) =>
                position === index ? { ...project, ...patch } : project,
              ),
            })
          }
          onAdd={() =>
            onChangeDraft({ ...draft, projects: [...draft.projects, BLANK_PROJECT] })
          }
          onRemove={(index) =>
            onChangeDraft({
              ...draft,
              projects: draft.projects.filter(
                (_, position) => position !== index,
              ),
            })
          }
        />

        <RevisionEducationFields
          education={draft.education}
          onChange={(index, patch) =>
            onChangeDraft({
              ...draft,
              education: draft.education.map((entry, position) =>
                position === index ? { ...entry, ...patch } : entry,
              ),
            })
          }
          onAdd={() =>
            onChangeDraft({
              ...draft,
              education: [...draft.education, BLANK_EDUCATION],
            })
          }
          onRemove={(index) =>
            onChangeDraft({
              ...draft,
              education: draft.education.filter(
                (_, position) => position !== index,
              ),
            })
          }
        />

        <RevisionCertificationFields
          certifications={draft.certifications}
          onChange={(index, patch) =>
            onChangeDraft({
              ...draft,
              certifications: draft.certifications.map(
                (certification, position) =>
                  position === index
                    ? { ...certification, ...patch }
                    : certification,
              ),
            })
          }
          onAdd={() =>
            onChangeDraft({
              ...draft,
              certifications: [...draft.certifications, BLANK_CERTIFICATION],
            })
          }
          onRemove={(index) =>
            onChangeDraft({
              ...draft,
              certifications: draft.certifications.filter(
                (_, position) => position !== index,
              ),
            })
          }
        />

        <RevisionLinkFields
          links={draft.links}
          onChange={(index, patch) =>
            onChangeDraft({
              ...draft,
              links: draft.links.map((link, position) =>
                position === index ? { ...link, ...patch } : link,
              ),
            })
          }
          onAdd={() =>
            onChangeDraft({ ...draft, links: [...draft.links, BLANK_LINK] })
          }
          onRemove={(index) =>
            onChangeDraft({
              ...draft,
              links: draft.links.filter((_, position) => position !== index),
            })
          }
        />
      </div>
    </details>
  );
}
