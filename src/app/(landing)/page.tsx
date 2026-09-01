import { AudienceSplitSection } from "@/app/(landing)/components/audience-split-section";
import { BentoSection } from "@/app/(landing)/components/bento-section";
import { DemoCaptureSection } from "@/app/(landing)/components/demo-capture-section";
import { FinalCtaSection } from "@/app/(landing)/components/final-cta-section";
import { HeroSection } from "@/app/(landing)/components/hero-section";
import { ProblemSection } from "@/app/(landing)/components/problem-section";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

export default function LandingPage() {
  return (
    <>
      <HeroSection />
      <ProblemSection />
      <BentoSection />
      <AudienceSplitSection />
      <DemoCaptureSection />
      <FinalCtaSection />
    </>
  );
}
