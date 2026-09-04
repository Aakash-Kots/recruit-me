"use client";

import { useRouter } from "next/navigation";
import { Plus } from "@phosphor-icons/react";
import { AppRoute } from "@/lib/enums/routes";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import type { WorkspaceSummary } from "@/lib/types/organizations";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/shadcn-components/select";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type OrgSwitcherProps = {
  workspaces: WorkspaceSummary[];
  activeSlug: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// A slug can never contain these characters, so the sentinel cannot collide.
/** The select value that stands for "create a new workspace". */
const CREATE_WORKSPACE_VALUE = "__create__";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Switches between the viewer's workspaces, or starts a new one. */
export function OrgSwitcher({ workspaces, activeSlug }: OrgSwitcherProps) {
  const router = useRouter();

  function handleValueChange(value: string) {
    if (value === CREATE_WORKSPACE_VALUE) {
      router.push(AppRoute.OrgNew);
      return;
    }
    if (value !== activeSlug) router.push(buildOrgRoute({ slug: value }));
  }

  return (
    <Select value={activeSlug} onValueChange={handleValueChange}>
      <SelectTrigger className="w-full cursor-pointer" aria-label="Workspace">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {workspaces.map((workspace) => (
          <SelectItem
            key={workspace.slug}
            value={workspace.slug}
            className="cursor-pointer"
          >
            {workspace.name}
          </SelectItem>
        ))}
        <SelectSeparator />
        <SelectItem value={CREATE_WORKSPACE_VALUE} className="cursor-pointer">
          <Plus />
          Create a workspace
        </SelectItem>
      </SelectContent>
    </Select>
  );
}
