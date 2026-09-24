"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Warning } from "@phosphor-icons/react";
import { updateWorkspace } from "@/app/org/[orgSlug]/actions";
import { SettingsBoxHeader } from "@/app/org/[orgSlug]/settings/components/settings-box-header";
import { ACTION_FALLBACK_ERROR_MESSAGE } from "@/lib/constants/errors";
import { ORGANIZATION_NAME_MAX_CHARACTERS } from "@/lib/constants/organizations";
import { StatusTone } from "@/lib/enums/status";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { Button } from "@/shadcn-components/button";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { AlertBanner } from "@/shared-components/alert-banner";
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
  const router = useRouter();
  const [draftName, setDraftName] = useState(name);
  const [savedName, setSavedName] = useState(name);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmitWorkspaceName(event: React.FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    setErrorMessage(null);

    // A dropped connection rejects instead of returning a failed result.
    try {
      const result = await updateWorkspace({ organizationId, name: draftName });
      if (!result.ok) {
        setErrorMessage(result.error.message);
        return;
      }
      setSavedName(result.data.name);
      setDraftName(result.data.name);
      router.refresh();
    } catch {
      setErrorMessage(ACTION_FALLBACK_ERROR_MESSAGE);
    } finally {
      setIsSaving(false);
    }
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
          <div className="flex w-full flex-col gap-3">
            {errorMessage === null ? null : (
              <AlertBanner tone={StatusTone.Red} icon={Warning}>
                {errorMessage}
              </AlertBanner>
            )}
            <div className="flex justify-end">
              <Button
                type="submit"
                size="sm"
                variant="outline"
                className="cursor-pointer"
                disabled={isSaving || draftName.trim() === savedName}
              >
                {isSaving ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        </ListBoxFooter>
      </form>
    </ListBox>
  );
}
