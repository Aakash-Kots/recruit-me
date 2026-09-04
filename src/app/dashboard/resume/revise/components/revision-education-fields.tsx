"use client";
import { Plus, Trash } from "@phosphor-icons/react";
import type { ResumeRevisionDraftEducation } from "@/lib/types/resume-revision";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionEducationFieldsProps = {
  education: ResumeRevisionDraftEducation[];
  onChange: (index: number, patch: Partial<ResumeRevisionDraftEducation>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The editable education list: institution, credential, and its date range. */
export function RevisionEducationFields({
  education,
  onChange,
  onAdd,
  onRemove,
}: RevisionEducationFieldsProps) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="text-sm font-medium">Education</legend>

      {education.map((entry, index) => (
        <div
          key={index}
          className="border-border/60 flex flex-col gap-3 border-t pt-4"
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`education-institution-${index}`}>
              Institution
            </Label>
            <Input
              id={`education-institution-${index}`}
              value={entry.institution}
              onChange={(event) =>
                onChange(index, { institution: event.target.value })
              }
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`education-credential-${index}`}>Credential</Label>
              <Input
                id={`education-credential-${index}`}
                value={entry.credential ?? ""}
                onChange={(event) =>
                  onChange(index, { credential: event.target.value || null })
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`education-field-${index}`}>Field of study</Label>
              <Input
                id={`education-field-${index}`}
                value={entry.fieldOfStudy ?? ""}
                onChange={(event) =>
                  onChange(index, { fieldOfStudy: event.target.value || null })
                }
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`education-start-${index}`}>Start</Label>
              <Input
                id={`education-start-${index}`}
                placeholder="YYYY"
                value={entry.startedOn ?? ""}
                onChange={(event) =>
                  onChange(index, { startedOn: event.target.value || null })
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`education-end-${index}`}>End</Label>
              <Input
                id={`education-end-${index}`}
                placeholder="YYYY"
                value={entry.endedOn ?? ""}
                onChange={(event) =>
                  onChange(index, { endedOn: event.target.value || null })
                }
              />
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground w-fit cursor-pointer"
            onClick={() => onRemove(index)}
          >
            <Trash weight="bold" />
            Remove education
          </Button>
        </div>
      ))}

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit cursor-pointer"
        onClick={onAdd}
      >
        <Plus weight="bold" />
        Add education
      </Button>
    </fieldset>
  );
}
