"use client";
import { Plus, X } from "@phosphor-icons/react";
import type { ResumeRevisionDraftSkill } from "@/lib/types/resume-revision";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionSkillFieldsProps = {
  skills: ResumeRevisionDraftSkill[];
  onChange: (index: number, name: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The editable skill list, one row per skill the candidate names. */
export function RevisionSkillFields({
  skills,
  onChange,
  onAdd,
  onRemove,
}: RevisionSkillFieldsProps) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="text-sm font-medium">Skills</legend>

      {skills.map((skill, index) => (
        <div key={index} className="flex items-end gap-2">
          <div className="flex flex-1 flex-col gap-1.5">
            <Label htmlFor={`skill-${index}`} className="sr-only">
              Skill
            </Label>
            <Input
              id={`skill-${index}`}
              value={skill.name}
              onChange={(event) => onChange(index, event.target.value)}
            />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-muted-foreground cursor-pointer"
            aria-label="Remove skill"
            onClick={() => onRemove(index)}
          >
            <X weight="bold" />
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
        Add skill
      </Button>
    </fieldset>
  );
}
