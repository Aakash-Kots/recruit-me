import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { TimedAssessmentDemoControls } from "@/app/dashboard/(shell)/assessments/timed-demo/components/timed-assessment-demo-controls";
import { TimedAssessmentDemoSession } from "@/app/dashboard/(shell)/assessments/timed-demo/components/timed-assessment-demo-session";
import { CandidateAssessmentScreen } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/candidate-assessment-screen";
import { buildTimedAssessmentDemoFixture } from "@/lib/helpers/timed-assessment-demo/build-timed-assessment-demo-fixture";
import { toTimedAssessmentDemoScenario } from "@/lib/helpers/timed-assessment-demo/to-timed-assessment-demo-scenario";
import type { TimedAssessmentDemoSearchParams } from "@/lib/types/timed-assessment-demo";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type TimedAssessmentDemoPageProps = {
  searchParams: Promise<TimedAssessmentDemoSearchParams>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = {
  title: "Timed assessment demo · recruit-me",
};

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

// Next inlines NODE_ENV at build time, so a production build never serves the demo.
/** The candidate's timed-assessment screens from hardcoded fixtures, walkable from invite to receipt. */
export default async function TimedAssessmentDemoPage({
  searchParams,
}: TimedAssessmentDemoPageProps) {
  if (process.env.NODE_ENV === "production") notFound();

  const scenario = toTimedAssessmentDemoScenario(await searchParams);
  const serverNow = new Date();
  const { detail, dashboard, harnessActivity } =
    buildTimedAssessmentDemoFixture({
      scenario,
      now: serverNow,
    });

  return (
    <TimedAssessmentDemoSession
      scenario={scenario}
      detail={detail}
      serverNow={serverNow}
    >
      <div className="flex w-full flex-1 flex-col gap-6">
        <CandidateAssessmentScreen
          detail={detail}
          dashboard={dashboard}
          harnessActivity={harnessActivity}
          serverNow={serverNow}
        />
      </div>
      <TimedAssessmentDemoControls scenario={scenario} />
    </TimedAssessmentDemoSession>
  );
}
