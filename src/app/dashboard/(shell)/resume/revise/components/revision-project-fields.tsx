"use client";
import { Plus, Trash } from "@phosphor-icons/react";
import type { ResumeRevisionDraftProject } from "@/lib/types/resume-revision";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionProjectFieldsProps = {
  projects: ResumeRevisionDraftProject[];
  onChange: (index: number, patch: Partial<ResumeRevisionDraftProject>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Name and description are edited on the document itself; a URL is an address
// rather than prose, so it is typed here where a typo is easy to see.
/** Structure only: which projects exist, when they ran, and where they live. */
export function RevisionProjectFields({
  projects,
  onChange,
  onAdd,
  onRemove,
}: RevisionProjectFieldsProps) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="text-sm font-medium">Projects</legend>

      {projects.map((project, index) => (
        <div
          key={index}
          className="border-border/60 flex flex-col gap-3 border-t pt-4"
        >
          <p className="text-sm font-medium">{project.name || "Untitled project"}</p>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`project-url-${index}`}>Link</Label>
            <Input
              id={`project-url-${index}`}
              placeholder="github.com/you/project"
              value={project.url ?? ""}
              onChange={(event) =>
                onChange(index, { url: event.target.value || null })
              }
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`project-start-${index}`}>Start</Label>
              <Input
                id={`project-start-${index}`}
                placeholder="YYYY"
                value={project.startedOn ?? ""}
                onChange={(event) =>
                  onChange(index, { startedOn: event.target.value || null })
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`project-end-${index}`}>End</Label>
              <Input
                id={`project-end-${index}`}
                placeholder="YYYY"
                value={project.endedOn ?? ""}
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
            Remove project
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
        Add project
      </Button>
    </fieldset>
  );
}
