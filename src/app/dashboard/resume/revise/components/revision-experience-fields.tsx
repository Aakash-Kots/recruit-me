"use client";
import { Plus, Trash } from "@phosphor-icons/react";
import type { ResumeRevisionDraftExperience } from "@/lib/types/resume-revision";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { Switch } from "@/shadcn-components/switch";
import { Textarea } from "@/shadcn-components/textarea";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionExperienceFieldsProps = {
  experiences: ResumeRevisionDraftExperience[];
  onChange: (index: number, patch: Partial<ResumeRevisionDraftExperience>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The editable list of roles: company, title, dates, and the prose beneath. */
export function RevisionExperienceFields({
  experiences,
  onChange,
  onAdd,
  onRemove,
}: RevisionExperienceFieldsProps) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="text-sm font-medium">Experience</legend>

      {experiences.map((experience, index) => (
        <div
          key={index}
          className="border-border/60 flex flex-col gap-3 border-t pt-4"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`experience-title-${index}`}>Title</Label>
              <Input
                id={`experience-title-${index}`}
                value={experience.title}
                onChange={(event) =>
                  onChange(index, { title: event.target.value })
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`experience-company-${index}`}>Company</Label>
              <Input
                id={`experience-company-${index}`}
                value={experience.companyName}
                onChange={(event) =>
                  onChange(index, { companyName: event.target.value })
                }
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`experience-start-${index}`}>Start</Label>
              <Input
                id={`experience-start-${index}`}
                placeholder="YYYY-MM"
                value={experience.startedOn ?? ""}
                onChange={(event) =>
                  onChange(index, { startedOn: event.target.value || null })
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`experience-end-${index}`}>End</Label>
              <Input
                id={`experience-end-${index}`}
                placeholder="YYYY-MM"
                value={experience.endedOn ?? ""}
                disabled={experience.isCurrent}
                onChange={(event) =>
                  onChange(index, { endedOn: event.target.value || null })
                }
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Switch
              id={`experience-current-${index}`}
              className="cursor-pointer"
              checked={experience.isCurrent}
              onCheckedChange={(checked) =>
                onChange(index, {
                  isCurrent: checked,
                  endedOn: checked ? null : experience.endedOn,
                })
              }
            />
            <Label htmlFor={`experience-current-${index}`}>
              I currently work here
            </Label>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`experience-description-${index}`}>
              What you did
            </Label>
            <Textarea
              id={`experience-description-${index}`}
              rows={4}
              value={experience.description ?? ""}
              onChange={(event) =>
                onChange(index, { description: event.target.value || null })
              }
            />
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-muted-foreground w-fit cursor-pointer"
            onClick={() => onRemove(index)}
          >
            <Trash weight="bold" />
            Remove role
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
        Add role
      </Button>
    </fieldset>
  );
}
