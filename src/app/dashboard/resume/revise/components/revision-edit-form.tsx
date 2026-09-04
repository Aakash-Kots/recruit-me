"use client";
import { ArrowLeft, Eye } from "@phosphor-icons/react";
import { RevisionEducationFields } from "@/app/dashboard/resume/revise/components/revision-education-fields";
import { RevisionExperienceFields } from "@/app/dashboard/resume/revise/components/revision-experience-fields";
import { RevisionSkillFields } from "@/app/dashboard/resume/revise/components/revision-skill-fields";
import type { ResumeRevisionDraft } from "@/lib/schemas";
import type {
  ResumeRevisionDraftEducation,
  ResumeRevisionDraftExperience,
} from "@/lib/types/resume-revision";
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

type RevisionEditFormProps = {
  draft: ResumeRevisionDraft;
  hasSuggestions: boolean;
  onChangeDraft: (draft: ResumeRevisionDraft) => void;
  onBackToSuggestions: () => void;
  onPreview: () => void;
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

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The structured editor for the whole draft, built from the live resume rows. */
export function RevisionEditForm({
  draft,
  hasSuggestions,
  onChangeDraft,
  onBackToSuggestions,
  onPreview,
}: RevisionEditFormProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Edit your profile</CardTitle>
        <CardDescription>
          Change anything here, then preview how it reads before you make it your
          resume.
        </CardDescription>
      </CardHeader>

      <CardContent className="flex flex-col gap-6">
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

        <RevisionSkillFields
          skills={draft.skills}
          onChange={(index, name) =>
            onChangeDraft({
              ...draft,
              skills: draft.skills.map((skill, position) =>
                position === index ? { name } : skill,
              ),
            })
          }
          onAdd={() =>
            onChangeDraft({ ...draft, skills: [...draft.skills, { name: "" }] })
          }
          onRemove={(index) =>
            onChangeDraft({
              ...draft,
              skills: draft.skills.filter((_, position) => position !== index),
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

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="w-fit cursor-pointer"
            onClick={onPreview}
          >
            <Eye weight="fill" />
            Preview
          </Button>

          {hasSuggestions ? (
            <Button
              type="button"
              variant="outline"
              className="w-fit cursor-pointer"
              onClick={onBackToSuggestions}
            >
              <ArrowLeft weight="bold" />
              Back to suggestions
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
