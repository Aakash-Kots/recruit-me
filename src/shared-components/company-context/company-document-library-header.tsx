"use client";

import { DotsThree, FilePlus, Trash } from "@phosphor-icons/react";
import { CompanyContextEditorPlacement } from "@/lib/enums/company-context";
import { GlassIconButtonVariant } from "@/lib/enums/glass-icon-button";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shadcn-components/dropdown-menu";
import { GlassIconButton } from "@/shared-components/glass-icon-button";
import { ListBoxHeader } from "@/shared-components/list-box";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyDocumentLibraryControls = {
  documentCount: number;
  onAddDocuments: () => void;
  /** Opens the caller's confirmation; the menu closes as it does. */
  onRemoveAll: () => void;
};

type CompanyDocumentLibraryHeaderProps = {
  placement: CompanyContextEditorPlacement;
  /** Null before the library opens, so the header shows no count or actions. */
  library: CompanyDocumentLibraryControls | null;
};

type LibraryActionsProps = {
  library: CompanyDocumentLibraryControls;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function LibraryActions({ library }: LibraryActionsProps) {
  return (
    <div className="flex shrink-0 items-center gap-2">
      <PrimaryCtaButton
        type="button"
        size="sm"
        className="cursor-pointer"
        onClick={library.onAddDocuments}
      >
        <FilePlus aria-hidden />
        Add documents
      </PrimaryCtaButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <GlassIconButton variant={GlassIconButtonVariant.Secondary} label="More actions">
            <DotsThree aria-hidden weight="bold" />
          </GlassIconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            variant="destructive"
            className="cursor-pointer"
            onSelect={library.onRemoveAll}
          >
            <Trash aria-hidden />
            Remove all documents
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The company documents card's header: its title and count, and ways to add or clear documents once any exist. */
export function CompanyDocumentLibraryHeader({
  placement,
  library,
}: CompanyDocumentLibraryHeaderProps) {
  const isSettings = placement === CompanyContextEditorPlacement.Settings;

  return (
    <ListBoxHeader variant={ListBoxHeaderVariant.Custom}>
      <div className="flex min-w-0 flex-col gap-0.5 py-1.5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">
            {isSettings ? "Company context" : "Your documents"}
          </h2>
          {library === null ? null : (
            <span className="bg-muted min-w-5 rounded-full px-1.5 text-center text-xs font-medium">
              {library.documentCount}
            </span>
          )}
        </div>
        {isSettings ? (
          <p className="text-muted-foreground text-xs">
            Handbooks, engineering standards and roadmaps that teach recruit-me how your team
            works. Every workspace manager can add or remove them.
          </p>
        ) : null}
      </div>
      {library === null ? null : <LibraryActions library={library} />}
    </ListBoxHeader>
  );
}
