"use client";
import { Plus, Trash } from "@phosphor-icons/react";
import type { ResumeRevisionDraftCertification } from "@/lib/types/resume-revision";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type RevisionCertificationFieldsProps = {
  certifications: ResumeRevisionDraftCertification[];
  onChange: (
    index: number,
    patch: Partial<ResumeRevisionDraftCertification>,
  ) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The credential and its issuer are edited on the document itself.
/** Structure only: which certifications exist, when, and their credential link. */
export function RevisionCertificationFields({
  certifications,
  onChange,
  onAdd,
  onRemove,
}: RevisionCertificationFieldsProps) {
  return (
    <fieldset className="flex flex-col gap-4">
      <legend className="text-sm font-medium">Certifications</legend>

      {certifications.map((certification, index) => (
        <div
          key={index}
          className="border-border/60 flex flex-col gap-3 border-t pt-4"
        >
          <p className="text-sm font-medium">
            {certification.name || "Untitled certification"}
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`certification-issued-${index}`}>Issued</Label>
              <Input
                id={`certification-issued-${index}`}
                placeholder="YYYY"
                value={certification.issuedOn ?? ""}
                onChange={(event) =>
                  onChange(index, { issuedOn: event.target.value || null })
                }
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`certification-url-${index}`}>Credential link</Label>
              <Input
                id={`certification-url-${index}`}
                placeholder="credly.com/badges/…"
                value={certification.credentialUrl ?? ""}
                onChange={(event) =>
                  onChange(index, { credentialUrl: event.target.value || null })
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
            Remove certification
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
        Add certification
      </Button>
    </fieldset>
  );
}
