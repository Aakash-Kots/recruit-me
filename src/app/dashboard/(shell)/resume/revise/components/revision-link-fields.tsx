"use client";
import { Plus, Trash } from "@phosphor-icons/react";
import type { ResumeRevisionDraftLink } from "@/lib/types/resume-revision";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionLinkFieldsProps = {
  links: ResumeRevisionDraftLink[];
  onChange: (index: number, patch: Partial<ResumeRevisionDraftLink>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The label is edited on the document beside the contact details; the address
// itself is typed here, where it is not competing with the resume's typography.
/** Structure only: which links the header carries, and where each one points. */
export function RevisionLinkFields({
  links,
  onChange,
  onAdd,
  onRemove,
}: RevisionLinkFieldsProps) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="text-sm font-medium">Links</legend>

      {links.map((link, index) => (
        <div
          key={index}
          className="border-border/60 flex flex-col gap-3 border-t pt-4"
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`link-url-${index}`}>
              {link.label || "Untitled link"}
            </Label>
            <Input
              id={`link-url-${index}`}
              placeholder="github.com/you"
              value={link.url}
              onChange={(event) => onChange(index, { url: event.target.value })}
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
            Remove link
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
        Add link
      </Button>
    </fieldset>
  );
}
