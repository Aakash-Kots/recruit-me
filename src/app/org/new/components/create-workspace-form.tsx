"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { XCircle } from "@phosphor-icons/react";
import { createWorkspace } from "@/app/org/actions";
import { ORGANIZATION_NAME_MAX_CHARACTERS } from "@/lib/constants/organizations";
import { AppRoute } from "@/lib/enums/routes";
import { StatusTone } from "@/lib/enums/status";
import { toOrganizationSlug } from "@/lib/helpers/organizations/to-organization-slug";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { AlertBanner } from "@/shared-components/alert-banner";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Names the workspace and previews the URL it will get. */
export function CreateWorkspaceForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const previewSlug = toOrganizationSlug(name);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage(null);

    const result = await createWorkspace({ name });
    if (!result.ok) {
      setIsSubmitting(false);
      setErrorMessage(result.error.message);
      return;
    }

    router.push(buildOrgRoute({ slug: result.data.slug }));
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="workspace-name">Workspace name</Label>
        <Input
          id="workspace-name"
          value={name}
          maxLength={ORGANIZATION_NAME_MAX_CHARACTERS}
          placeholder="Acme Robotics"
          autoFocus
          onChange={(event) => setName(event.target.value)}
        />
        <p className="text-muted-foreground font-mono text-xs">
          {AppRoute.OrgRoot}/{previewSlug === "" ? "…" : previewSlug}
        </p>
      </div>

      {errorMessage ? (
        <AlertBanner tone={StatusTone.Red} icon={XCircle}>
          {errorMessage}
        </AlertBanner>
      ) : null}

      <PrimaryCtaButton
        type="submit"
        className="h-9.5 w-full"
        disabled={isSubmitting || previewSlug === ""}
      >
        {isSubmitting ? "Creating…" : "Create workspace"}
      </PrimaryCtaButton>
    </form>
  );
}
