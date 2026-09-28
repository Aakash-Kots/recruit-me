import type { ReactNode } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { isFollowUpEnterable } from "@/lib/helpers/assessment-follow-ups/is-follow-up-enterable";
import { buildCandidateAssessmentRoute } from "@/lib/helpers/routes/build-candidate-assessment-route";
import { requireUser } from "@/server/auth";
import { loadCandidateAssessment } from "@/server/services/assessments/load-assessment";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpLayoutProps = {
  children: ReactNode;
  params: Promise<{ assessmentId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Follow-up · recruit-me" };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Someone else's assessment, a follow-up not yet agreed to, and one already
// closed all land on the detail page, whose card explains the state.
/** The follow-up frame: a gate on consent and an open window, one screen tall. */
export default async function FollowUpLayout({
  children,
  params,
}: FollowUpLayoutProps) {
  const { assessmentId } = await params;
  const user = await requireUser();

  const detail = await loadCandidateAssessment({
    userId: user.id,
    assessmentId,
  }).catch((error: unknown) => {
    if (error instanceof AssessmentNotFoundError) return null;
    throw error;
  });

  if (
    detail === null ||
    !isFollowUpEnterable({
      assessmentStatus: detail.status,
      followUp: detail.followUp,
    })
  ) {
    redirect(buildCandidateAssessmentRoute({ assessmentId }));
  }

  return <div className="flex h-dvh flex-col overflow-hidden">{children}</div>;
}
