"use client";

import { CompanyDocumentDropzoneVariant } from "@/lib/enums/company-context";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shadcn-components/dialog";
import { CompanyDocumentDropzone } from "@/shared-components/company-context/company-document-dropzone";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyDocumentUploadDialogProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onFilesSelected: (files: File[]) => void;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Closes the moment files are picked: their rows carry the progress from there.
/** A dialog for adding more company documents once some are already listed. */
export function CompanyDocumentUploadDialog({
  isOpen,
  onOpenChange,
  onFilesSelected,
}: CompanyDocumentUploadDialogProps) {
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add documents</DialogTitle>
          <DialogDescription>
            They&apos;re read in the background, so you can keep working.
          </DialogDescription>
        </DialogHeader>
        <CompanyDocumentDropzone
          variant={CompanyDocumentDropzoneVariant.Compact}
          onFilesSelected={(files) => {
            onOpenChange(false);
            onFilesSelected(files);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
