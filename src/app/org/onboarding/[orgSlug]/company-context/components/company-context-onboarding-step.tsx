"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { COMPANY_DOCUMENT_LIVE_STATUSES } from "@/lib/constants/company-context";
import { CompanyContextEditorPlacement } from "@/lib/enums/company-context";
import { OrgOnboardingStep } from "@/lib/enums/onboarding";
import { resolveNextOnboardingRoute } from "@/lib/helpers/onboarding/resolve-next-onboarding-route";
import type { CompanySourceSummary } from "@/lib/types/company-context";
import { Button } from "@/shadcn-components/button";
import { CompanyContextSourcesEditor } from "@/shared-components/company-context/company-context-sources-editor";
import { LiveDot } from "@/shared-components/live-dot";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CompanyContextOnboardingStepProps = {
  organizationId: string;
  organizationName: string;
  orgSlug: string;
  sources: CompanySourceSummary[];
  serverNow: Date;
};

type CompanyContextHeadingProps = {
  organizationName: string;
};

type CompanyContextFooterProps = {
  nextRoute: string;
  continueLabel: string;
  /** Uploads or reading still under way, which carry on after the step is left. */
  isWorking: boolean;
  onContinue: () => void;
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CompanyContextHeading({ organizationName }: CompanyContextHeadingProps) {
  return (
    <div className="flex flex-col items-center gap-3 text-center">
      <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        Teach recruit-me about {organizationName}
      </h1>
      <p className="text-muted-foreground max-w-lg text-base text-pretty">
        Handbooks, engineering standards and roadmaps ground the copilot and
        your briefs in how your team works. You can add more later in Settings.
      </p>
    </div>
  );
}

function CompanyContextFooter({
  nextRoute,
  continueLabel,
  isWorking,
  onContinue,
}: CompanyContextFooterProps) {
  return (
    <div className="flex w-full flex-wrap items-center justify-between gap-3">
      <p
        aria-live="polite"
        className="text-muted-foreground flex min-h-5 items-center gap-2 text-sm"
      >
        {isWorking ? (
          <>
            <LiveDot />
            We&apos;ll keep reading in the background
          </>
        ) : null}
      </p>
      <div className="ml-auto flex items-center gap-3">
        <Button asChild variant="ghost" className="cursor-pointer">
          <Link href={nextRoute}>Skip for now</Link>
        </Button>
        <PrimaryCtaButton type="button" className="cursor-pointer" onClick={onContinue}>
          {continueLabel}
        </PrimaryCtaButton>
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The company-context set-up step: upload documents, then continue or skip. */
export function CompanyContextOnboardingStep({
  organizationId,
  organizationName,
  orgSlug,
  sources,
  serverNow,
}: CompanyContextOnboardingStepProps) {
  const router = useRouter();
  const [isUploading, setIsUploading] = useState(false);
  const [isWaitingForUploads, setIsWaitingForUploads] = useState(false);
  // Read from upload callbacks that close over an earlier render, so a ref.
  const isWaitingForUploadsRef = useRef(false);

  const nextRoute = resolveNextOnboardingRoute({
    slug: orgSlug,
    currentStep: OrgOnboardingStep.CompanyContext,
  });
  const hasDocuments = sources.some((source) => source.documents.length > 0);
  const isReading = sources.some((source) =>
    source.documents.some((document) =>
      COMPANY_DOCUMENT_LIVE_STATUSES.includes(document.status),
    ),
  );
  const continueLabel = isWaitingForUploads
    ? "Finishing upload…"
    : hasDocuments || isUploading
      ? "Continue"
      : "Skip";

  // Leaving mid-PUT would strand a pending row, so Continue waits for confirms.
  function handleUploadingChange(nextIsUploading: boolean) {
    setIsUploading(nextIsUploading);
    if (!nextIsUploading && isWaitingForUploadsRef.current) {
      router.push(nextRoute);
    }
  }

  function handleContinue() {
    if (!isUploading) {
      router.push(nextRoute);
      return;
    }
    isWaitingForUploadsRef.current = true;
    setIsWaitingForUploads(true);
  }

  return (
    <div className="flex w-full flex-col items-center gap-8">
      <CompanyContextHeading organizationName={organizationName} />
      <div className="w-full">
        <CompanyContextSourcesEditor
          placement={CompanyContextEditorPlacement.Onboarding}
          organizationId={organizationId}
          sources={sources}
          serverNow={serverNow}
          onUploadingChange={handleUploadingChange}
        />
      </div>
      <CompanyContextFooter
        nextRoute={nextRoute}
        continueLabel={continueLabel}
        isWorking={isUploading || isReading}
        onContinue={handleContinue}
      />
    </div>
  );
}
