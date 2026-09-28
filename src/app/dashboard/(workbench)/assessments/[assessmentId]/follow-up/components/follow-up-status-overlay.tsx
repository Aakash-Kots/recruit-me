"use client";

import {
  CheckCircle,
  CircleNotch,
  Timer,
  Warning,
} from "@phosphor-icons/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { FollowUpSessionPhase } from "@/lib/enums/assessment-follow-ups";
import { pluralize } from "@/lib/helpers/common/pluralize";
import { buildCandidateAssessmentRoute } from "@/lib/helpers/routes/build-candidate-assessment-route";
import { Button } from "@/shadcn-components/button";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpStatusOverlayProps =
  | {
      phase: FollowUpSessionPhase.Finishing;
      /** Recorded segments still on their way to storage. */
      pendingUploadCount: number;
      /** Why completing failed, or null while it is still in flight. */
      errorMessage: string | null;
      onRetry: () => void;
    }
  | {
      phase: FollowUpSessionPhase.TimeUp;
      assessmentId: string;
      pendingUploadCount: number;
    };

type OverlayFrameProps = {
  icon: ReactNode;
  title: string;
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function describeUploads(pendingUploadCount: number): string {
  return pendingUploadCount === 0
    ? "Your recording is saved."
    : `Saving your recording: ${pluralize(pendingUploadCount, "part")} left. Keep this tab open.`;
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function OverlayFrame({ icon, title, children }: OverlayFrameProps) {
  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      className="bg-background/80 animate-in fade-in fixed inset-0 z-50 flex items-center justify-center p-6 backdrop-blur-sm duration-300 motion-reduce:animate-none"
    >
      <div className="bg-card flex w-full max-w-md flex-col items-center gap-3 rounded-xl border p-8 text-center shadow-lg">
        {icon}
        <h1 className="text-lg font-semibold text-balance">{title}</h1>
        {children}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The blocking screen while finishing, or once the follow-up's time has run out. */
export function FollowUpStatusOverlay(props: FollowUpStatusOverlayProps) {
  if (props.phase === FollowUpSessionPhase.TimeUp) {
    return (
      <OverlayFrame
        icon={<Timer aria-hidden className="text-status-amber size-8" />}
        title="Time's up"
      >
        <p className="text-muted-foreground text-sm text-pretty">
          The follow-up has closed, and your answers so far are sent as they
          are. {describeUploads(props.pendingUploadCount)}
        </p>
        <Button asChild variant="outline" className="cursor-pointer">
          <Link
            href={buildCandidateAssessmentRoute({
              assessmentId: props.assessmentId,
            })}
          >
            Back to assessment
          </Link>
        </Button>
      </OverlayFrame>
    );
  }

  if (props.errorMessage !== null) {
    return (
      <OverlayFrame
        icon={<Warning aria-hidden className="text-destructive size-8" />}
        title="Your follow-up could not be finished"
      >
        <p className="text-muted-foreground text-sm text-pretty">
          {props.errorMessage}
        </p>
        <PrimaryCtaButton
          type="button"
          className="cursor-pointer"
          onClick={props.onRetry}
        >
          Try again
        </PrimaryCtaButton>
      </OverlayFrame>
    );
  }

  return (
    <OverlayFrame
      icon={
        props.pendingUploadCount === 0 ? (
          <CheckCircle aria-hidden className="text-primary size-8" />
        ) : (
          <CircleNotch
            aria-hidden
            className="text-muted-foreground size-8 motion-safe:animate-spin"
          />
        )
      }
      title="Finishing your follow-up"
    >
      <p
        className="text-muted-foreground text-sm text-pretty"
        aria-live="polite"
      >
        {describeUploads(props.pendingUploadCount)}
      </p>
    </OverlayFrame>
  );
}
