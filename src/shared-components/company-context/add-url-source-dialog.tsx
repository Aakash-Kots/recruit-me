"use client";

import { type FormEvent, useId, useState } from "react";
import {
  URL_SOURCE_DEFAULT_MAX_PAGES,
  URL_SOURCE_MAX_PAGES_OPTIONS,
  URL_SOURCE_MAX_URL_LENGTH,
} from "@/lib/constants/company-context";
import {
  CompanyContextEditorPlacement,
  CompanyDocumentType,
  UrlSourceMode,
} from "@/lib/enums/company-context";
import { toCompanyDocumentType } from "@/lib/helpers/company-context/to-company-document-type";
import type { CreateUrlCompanySourceInput } from "@/lib/schemas";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shadcn-components/dialog";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { RadioGroup, RadioGroupItem } from "@/shadcn-components/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";
import { Switch } from "@/shadcn-components/switch";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AddUrlSourceDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  placement: CompanyContextEditorPlacement;
  organizationId: string;
  /** Called on submit; the caller closes the dialog and creates the source optimistically. */
  onSubmit: (input: CreateUrlCompanySourceInput) => void;
};

type AddUrlSourceFormProps = {
  organizationId: string;
  onSubmit: (input: CreateUrlCompanySourceInput) => void;
};

type DocumentTypeOption = {
  documentType: CompanyDocumentType;
  label: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const DOCUMENT_TYPE_OPTIONS: readonly DocumentTypeOption[] = [
  { documentType: CompanyDocumentType.Page, label: "Website" },
  { documentType: CompanyDocumentType.Blog, label: "Engineering blog" },
  { documentType: CompanyDocumentType.Handbook, label: "Handbook" },
  { documentType: CompanyDocumentType.EngineeringStandards, label: "Engineering docs" },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

// Lives inside the dialog content, which unmounts on close, so every open starts blank.
function AddUrlSourceForm({ organizationId, onSubmit }: AddUrlSourceFormProps) {
  const fieldId = useId();
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState(UrlSourceMode.Crawl);
  const [maxPages, setMaxPages] = useState(URL_SOURCE_DEFAULT_MAX_PAGES);
  const [isScopedToPath, setIsScopedToPath] = useState(false);
  const [documentType, setDocumentType] = useState(CompanyDocumentType.Page);

  const urlId = `${fieldId}-url`;
  const scopedId = `${fieldId}-scoped`;
  const typedUrl = url.includes("://") ? url : `https://${url}`;
  const typedPath = URL.canParse(typedUrl) ? new URL(typedUrl).pathname : "/";

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    onSubmit(
      mode === UrlSourceMode.Page
        ? { organizationId, url, mode, isScopedToPath: false, documentType }
        : { organizationId, url, mode, maxPages, isScopedToPath, documentType },
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={urlId}>URL</Label>
        <Input
          id={urlId}
          value={url}
          inputMode="url"
          autoComplete="url"
          maxLength={URL_SOURCE_MAX_URL_LENGTH}
          placeholder="acme.com/engineering"
          autoFocus
          onChange={(event) => setUrl(event.target.value)}
        />
      </div>

      <RadioGroup
        aria-label="What to read"
        value={mode}
        className="flex flex-col gap-2"
        onValueChange={(value) =>
          setMode(value === UrlSourceMode.Page ? UrlSourceMode.Page : UrlSourceMode.Crawl)
        }
      >
        <Label className="flex cursor-pointer items-center gap-2 font-normal">
          <RadioGroupItem value={UrlSourceMode.Page} className="cursor-pointer" />
          Just this page
        </Label>
        <Label className="flex cursor-pointer items-center gap-2 font-normal">
          <RadioGroupItem value={UrlSourceMode.Crawl} className="cursor-pointer" />
          This page and linked pages on the same site
        </Label>
      </RadioGroup>

      {mode === UrlSourceMode.Crawl ? (
        <div className="flex flex-col gap-3 pl-6">
          <div className="flex items-center justify-between gap-3">
            <Label className="font-normal">Up to</Label>
            <Select value={String(maxPages)} onValueChange={(value) => setMaxPages(Number(value))}>
              <SelectTrigger className="w-32 cursor-pointer" size="sm" aria-label="Page limit">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {URL_SOURCE_MAX_PAGES_OPTIONS.map((option) => (
                  <SelectItem key={option} value={String(option)} className="cursor-pointer">
                    {option} pages
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor={scopedId} className="flex-col items-start gap-0.5 font-normal">
              Only pages under this path
              <span className="text-muted-foreground text-xs">
                {typedPath === "/"
                  ? "Add a path to the URL to narrow the crawl."
                  : `Under ${typedPath}`}
              </span>
            </Label>
            <Switch
              id={scopedId}
              checked={isScopedToPath}
              className="cursor-pointer"
              onCheckedChange={setIsScopedToPath}
            />
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <Label className="font-normal">What is it?</Label>
        <Select
          value={documentType}
          onValueChange={(value) => setDocumentType(toCompanyDocumentType(value))}
        >
          <SelectTrigger className="w-44 cursor-pointer" size="sm" aria-label="What is it?">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DOCUMENT_TYPE_OPTIONS.map((option) => (
              <SelectItem
                key={option.documentType}
                value={option.documentType}
                className="cursor-pointer"
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <DialogFooter>
        <PrimaryCtaButton type="submit" className="cursor-pointer" disabled={url.trim() === ""}>
          Add website
        </PrimaryCtaButton>
      </DialogFooter>
    </form>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A bare "acme.com" is fine: the server takes it as https. Private addresses,
// duplicates and the source limit are refused there and toast after the dialog closes.
/** Asks for a public URL, whether to crawl beyond it, and what kind of content it is. */
export function AddUrlSourceDialog({
  isOpen,
  onOpenChange,
  placement,
  organizationId,
  onSubmit,
}: AddUrlSourceDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a website</DialogTitle>
          <DialogDescription>
            {placement === CompanyContextEditorPlacement.Onboarding
              ? "Paste your website or engineering blog. recruit-me reads its public pages and re-reads them daily."
              : "recruit-me reads the public pages and re-reads them daily. Pages that need JavaScript to show text can't be read."}
          </DialogDescription>
        </DialogHeader>
        <AddUrlSourceForm organizationId={organizationId} onSubmit={onSubmit} />
      </DialogContent>
    </Dialog>
  );
}
