"use client";

import { Plus } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { createWorkspaceBrief } from "@/app/org/[orgSlug]/actions";
import { ASSESSMENT_BRIEF_UNTITLED_TITLE } from "@/lib/constants/assessments";
import { WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE } from "@/lib/constants/organizations";
import { buildOrgBriefRoute } from "@/lib/helpers/routes/build-org-route";
import { Button } from "@/shadcn-components/button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type NewBriefButtonProps = {
  organizationId: string;
  orgSlug: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Nothing is asked up front: the brief is created blank and named in the editor,
// where the title field is the first thing on the page.
/** Creates a blank draft brief and opens it in the editor. */
export function NewBriefButton({ organizationId, orgSlug }: NewBriefButtonProps) {
  const router = useRouter();
  const [isCreating, setIsCreating] = useState(false);

  async function handleCreate(): Promise<void> {
    setIsCreating(true);
    try {
      const result = await createWorkspaceBrief({
        organizationId,
        title: ASSESSMENT_BRIEF_UNTITLED_TITLE,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        setIsCreating(false);
        return;
      }
      router.push(buildOrgBriefRoute({ slug: orgSlug, briefId: result.data.id }));
    } catch {
      toast.error(WORKSPACE_ACTION_NETWORK_ERROR_MESSAGE);
      setIsCreating(false);
    }
  }

  return (
    <Button
      type="button"
      disabled={isCreating}
      className="cursor-pointer"
      onClick={() => void handleCreate()}
    >
      <Plus aria-hidden />
      {isCreating ? "Creating…" : "New brief"}
    </Button>
  );
}
