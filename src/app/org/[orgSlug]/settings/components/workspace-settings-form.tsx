"use client";

import { useState } from "react";
import { updateWorkspace } from "@/app/org/[orgSlug]/actions";
import { SettingsBoxHeader } from "@/app/org/[orgSlug]/settings/components/settings-box-header";
import { useOptimisticAction } from "@/hooks/use-optimistic-action";
import { ORGANIZATION_NAME_MAX_CHARACTERS } from "@/lib/constants/organizations";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { ListBox, ListBoxFooter } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkspaceSettingsFormProps = {
  organizationId: string;
  name: string;
  slug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Renames the workspace; shows the slug so nobody looks for a way to change it. */
export function WorkspaceSettingsForm({
  organizationId,
  name,
  slug,
}: WorkspaceSettingsFormProps) {
  const [draftName, setDraftName] = useState(name);
  const {
    state: savedName,
    commit,
    isPending: isSaving,
  } = useOptimisticAction(name);

  function handleSubmitWorkspaceName(event: React.FormEvent) {
    event.preventDefault();
    const previousName = savedName;
    const nextName = draftName.trim();
    setDraftName(nextName);
    commit({
      apply: () => nextName,
      action: () => updateWorkspace({ organizationId, name: nextName }),
      onError: () => setDraftName(previousName),
    });
  }

  return (
    <ListBox>
      <SettingsBoxHeader
        title="General"
        description="The name is shown to members and in search. The URL is fixed for the life of the workspace."
      />

      <form onSubmit={handleSubmitWorkspaceName}>
        <div className="flex max-w-2xl flex-col gap-4 px-4 py-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="workspace-settings-name">Name</Label>
            <Input
              id="workspace-settings-name"
              value={draftName}
              maxLength={ORGANIZATION_NAME_MAX_CHARACTERS}
              onChange={(event) => setDraftName(event.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="workspace-settings-slug">URL</Label>
            <Input
              id="workspace-settings-slug"
              value={buildOrgRoute({ slug })}
              readOnly
              className="text-muted-foreground font-mono"
            />
          </div>
        </div>

        <ListBoxFooter>
          <div className="flex w-full justify-end">
            <Button
              type="submit"
              size="sm"
              variant="outline"
              className="cursor-pointer"
              disabled={draftName.trim() === savedName}
            >
              {isSaving ? "Saving…" : "Save"}
            </Button>
          </div>
        </ListBoxFooter>
      </form>
    </ListBox>
  );
}
