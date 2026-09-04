"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Warning } from "@phosphor-icons/react";
import { updateWorkspace } from "@/app/org/[orgSlug]/actions";
import { ORGANIZATION_NAME_MAX_CHARACTERS } from "@/lib/constants/organizations";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { Alert, AlertDescription } from "@/shadcn-components/alert";
import { Button } from "@/shadcn-components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shadcn-components/card";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";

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

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    setErrorMessage(null);

    const result = await updateWorkspace({ organizationId, name: draftName });
    setIsSaving(false);
    if (!result.ok) {
      setErrorMessage(result.error.message);
      return;
    }

    setSavedName(result.data.name);
    setDraftName(result.data.name);
    router.refresh();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>General</CardTitle>
        <CardDescription>
          The name is shown to members and in search. The URL is fixed for the
          life of the workspace.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
              className="font-mono"
            />
          </div>

          {errorMessage ? (
            <Alert variant="destructive">
              <Warning />
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          ) : null}

          <div>
            <Button
              type="submit"
              size="sm"
              className="cursor-pointer"
              disabled={isSaving || draftName.trim() === savedName}
            >
              <Check />
              {isSaving ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
