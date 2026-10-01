import { AssessmentTypesSection } from "@/app/(landing)/components/assessment-types-section";
import { CandidateStrip } from "@/app/(landing)/components/candidate-strip";
import { CopilotSection } from "@/app/(landing)/components/copilot-section";
import { EnvironmentsSection } from "@/app/(landing)/components/environments-section";
import { EvaluationSection } from "@/app/(landing)/components/evaluation-section";
import { FinalCtaSection } from "@/app/(landing)/components/final-cta-section";
import { HeroSection } from "@/app/(landing)/components/hero-section";
import { HowItWorksSection } from "@/app/(landing)/components/how-it-works-section";
import { ShiftSection } from "@/app/(landing)/components/shift-section";
import { TrustSection } from "@/app/(landing)/components/trust-section";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

export default function LandingPage() {
  return (
    <>
      <HeroSection />
      <ShiftSection />
      <HowItWorksSection />
      <EnvironmentsSection />
      <AssessmentTypesSection />
      <EvaluationSection />
      <CopilotSection />
      <TrustSection />
      <CandidateStrip />
      <FinalCtaSection />
    </>
  );
}
