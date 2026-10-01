import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CandidateAssessmentScreen } from "@/app/dashboard/(shell)/assessments/[assessmentId]/components/candidate-assessment-screen";
import { SimulationAssessmentDemoControls } from "@/app/dashboard/(shell)/assessments/simulation-demo/components/simulation-assessment-demo-controls";
import { SimulationAssessmentDemoSession } from "@/app/dashboard/(shell)/assessments/simulation-demo/components/simulation-assessment-demo-session";
import { buildSimulationAssessmentDemoFixture } from "@/lib/helpers/simulation-assessment-demo/build-simulation-assessment-demo-fixture";
import { buildSimulationAssessmentDemoHref } from "@/lib/helpers/simulation-assessment-demo/build-simulation-assessment-demo-href";
import { toSimulationAssessmentDemoScenario } from "@/lib/helpers/simulation-assessment-demo/to-simulation-assessment-demo-scenario";
import type { SimulationAssessmentDemoSearchParams } from "@/lib/types/simulation-assessment-demo";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SimulationAssessmentDemoPageProps = {
  searchParams: Promise<SimulationAssessmentDemoSearchParams>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = {
  title: "Job simulation demo · Kismet",
};

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

// Next inlines NODE_ENV at build time, so a production build never serves the demo.
/** The candidate's job-simulation screens from hardcoded fixtures and a scripted call, walkable from invite to receipt. */
export default async function SimulationAssessmentDemoPage({
  searchParams,
}: SimulationAssessmentDemoPageProps) {
  if (process.env.NODE_ENV === "production") notFound();

  const scenario = toSimulationAssessmentDemoScenario(await searchParams);
  const serverNow = new Date();
  const detail = buildSimulationAssessmentDemoFixture({
    scenario,
    now: serverNow,
  });

  return (
    <SimulationAssessmentDemoSession
      key={buildSimulationAssessmentDemoHref(scenario)}
      scenario={scenario}
    >
      <div className="flex w-full flex-1 flex-col gap-6">
        <CandidateAssessmentScreen
          detail={detail}
          dashboard={null}
          harnessActivity={null}
          serverNow={serverNow}
        />
      </div>
      <SimulationAssessmentDemoControls scenario={scenario} />
    </SimulationAssessmentDemoSession>
  );
}
