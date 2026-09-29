"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LinkSimple, XCircle } from "@phosphor-icons/react";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type Transition,
} from "motion/react";
import { createWorkspace } from "@/app/org/actions";
import { WorkspaceSetupScene } from "@/app/org/new/components/workspace-setup-scene";
import { WORKSPACE_SETUP_MIN_MS } from "@/lib/constants/onboarding";
import { ORGANIZATION_NAME_MAX_CHARACTERS } from "@/lib/constants/organizations";
import { AppRoute } from "@/lib/enums/routes";
import { StatusTone } from "@/lib/enums/status";
import { resolveNextOnboardingRoute } from "@/lib/helpers/onboarding/resolve-next-onboarding-route";
import { toOrganizationSlug } from "@/lib/helpers/organizations/to-organization-slug";
import { buildOrgRoute } from "@/lib/helpers/routes/build-org-route";
import { Input } from "@/shadcn-components/input";
import { Label } from "@/shadcn-components/label";
import { AlertBanner } from "@/shared-components/alert-banner";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkspaceUrlPreviewProps = {
  /** Empty until the name has a character the slug can keep. */
  slug: string;
};

type CreateWorkspaceFormProps = {
  name: string;
  previewSlug: string;
  errorMessage: string | null;
  onNameChange: (name: string) => void;
  onSubmit: (event: React.FormEvent) => void;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const SWAP_TRANSITION: Transition = { duration: 0.2, ease: "easeOut" };

const REDUCED_MOTION_TRANSITION: Transition = { duration: 0 };

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CreateWorkspaceHeading() {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        Name your workspace
      </h1>
      <p className="text-muted-foreground max-w-lg text-base text-pretty">
        A workspace is where your team creates roles, sends assessments and
        reviews candidates together.
      </p>
    </div>
  );
}

function WorkspaceUrlPreview({ slug }: WorkspaceUrlPreviewProps) {
  return (
    <div className="bg-muted/60 flex items-center gap-2.5 rounded-lg px-3.5 py-3">
      <LinkSimple aria-hidden className="text-muted-foreground size-4 shrink-0" />
      <span className="text-muted-foreground shrink-0 text-sm">Workspace URL</span>
      <span className="ml-auto min-w-0 truncate font-mono text-sm">
        <span className="text-muted-foreground">{AppRoute.OrgRoot}/</span>
        <span
          className={
            slug === "" ? "text-muted-foreground/60" : "text-foreground font-medium"
          }
        >
          {slug === "" ? "your-workspace" : slug}
        </span>
      </span>
    </div>
  );
}

function CreateWorkspaceForm({
  name,
  previewSlug,
  errorMessage,
  onNameChange,
  onSubmit,
}: CreateWorkspaceFormProps) {
  return (
    <form
      onSubmit={onSubmit}
      className="border-border bg-card flex w-full max-w-xl flex-col gap-6 rounded-xl border p-6 shadow-xs sm:p-8"
    >
      <div className="flex flex-col gap-2.5">
        <Label htmlFor="workspace-name" className="text-base">
          Workspace name
        </Label>
        <Input
          id="workspace-name"
          value={name}
          maxLength={ORGANIZATION_NAME_MAX_CHARACTERS}
          placeholder="Acme Robotics"
          autoFocus
          className="h-12 px-4 text-lg md:text-lg"
          onChange={(event) => onNameChange(event.target.value)}
        />
        <p className="text-muted-foreground text-sm">
          Usually your company or team name.
        </p>
      </div>

      <WorkspaceUrlPreview slug={previewSlug} />

      {errorMessage ? (
        <AlertBanner tone={StatusTone.Red} icon={XCircle}>
          {errorMessage}
        </AlertBanner>
      ) : null}

      <PrimaryCtaButton
        type="submit"
        className="h-11 w-full cursor-pointer text-base"
        disabled={previewSlug === ""}
      >
        Create workspace
      </PrimaryCtaButton>
    </form>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The scene holds for a minimum even when the save is instant, so the swap never
// flashes; a refused save drops straight back to the form with the name intact.
/** Names the workspace, then plays the setup scene while it is created and opened. */
export function CreateWorkspaceStep() {
  const router = useRouter();
  const prefersReducedMotion = useReducedMotion();
  const [name, setName] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSettingUp, setIsSettingUp] = useState(false);

  const previewSlug = toOrganizationSlug(name);
  const swapTransition = prefersReducedMotion
    ? REDUCED_MOTION_TRANSITION
    : SWAP_TRANSITION;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const startedAt = Date.now();
    setIsSettingUp(true);
    setErrorMessage(null);

    const result = await createWorkspace({ name });
    if (!result.ok) {
      setIsSettingUp(false);
      setErrorMessage(result.error.message);
      return;
    }

    const nextRoute = resolveNextOnboardingRoute({
      slug: result.data.slug,
      currentStep: null,
    });
    router.prefetch(nextRoute);
    // The step's Skip lands on the overview, so it is warm too.
    router.prefetch(buildOrgRoute({ slug: result.data.slug }));
    const remainingMs = WORKSPACE_SETUP_MIN_MS - (Date.now() - startedAt);
    if (remainingMs > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, remainingMs));
    }

    // No refresh after the push: the next route was never visited, so it
    // renders fresh, and a queued refresh could strand the push unrendered.
    router.push(nextRoute);
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      {isSettingUp ? (
        <motion.div
          key="setup-scene"
          className="flex w-full justify-center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={swapTransition}
        >
          <WorkspaceSetupScene />
        </motion.div>
      ) : (
        <motion.div
          key="name-form"
          className="flex w-full flex-col items-center gap-8"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={swapTransition}
        >
          <CreateWorkspaceHeading />
          <CreateWorkspaceForm
            name={name}
            previewSlug={previewSlug}
            errorMessage={errorMessage}
            onNameChange={setName}
            onSubmit={handleSubmit}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
