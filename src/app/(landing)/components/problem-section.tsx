import { ArrowRight, FileText, GitBranch } from "@phosphor-icons/react/ssr";
import { LandingSectionId } from "@/lib/enums/landing";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ClaimEvidenceRowProps = {
  claim: string;
  evidence: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CLAIM_TO_EVIDENCE = [
  { claim: "Proficient in Go", evidence: "47 commits · Go 68% · 3 repos" },
  { claim: "Led backend work", evidence: "8-month unbroken streak" },
  { claim: "Built a dashboard", evidence: "Live demo captured on video" },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ProblemHeading() {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        A résumé flattens everything a candidate built.
      </h2>
      <p className="text-muted-foreground mt-4 text-pretty">
        Every line on the left is an assertion you are asked to trust. Every
        line on the right already exists, timestamped and public.
      </p>
    </div>
  );
}

function ClaimEvidenceRow({ claim, evidence }: ClaimEvidenceRowProps) {
  return (
    <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
      <div className="border-border bg-muted/40 text-muted-foreground rounded-lg border border-dashed px-4 py-3 text-sm">
        &ldquo;{claim}&rdquo;
      </div>
      <ArrowRight className="text-primary mx-auto hidden size-4 sm:block" />
      <div className="border-primary/30 bg-accent/50 text-accent-foreground rounded-lg border px-4 py-3 font-mono text-sm">
        {evidence}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Contrasts résumé claims against the evidence already on GitHub. */
export function ProblemSection() {
  return (
    <section id={LandingSectionId.Problem} className="scroll-mt-14 px-6 py-24">
      <div className="mx-auto max-w-4xl">
        <BlurFade inView>
          <ProblemHeading />
        </BlurFade>

        <div className="mt-12 space-y-3">
          <div className="text-muted-foreground grid grid-cols-1 gap-3 text-xs font-medium tracking-wide uppercase sm:grid-cols-[1fr_auto_1fr]">
            <span className="flex items-center gap-2">
              <FileText className="size-3.5" />
              What the résumé says
            </span>
            <span className="hidden w-4 sm:block" />
            <span className="text-primary flex items-center gap-2">
              <GitBranch className="size-3.5" />
              What actually happened
            </span>
          </div>

          {CLAIM_TO_EVIDENCE.map(({ claim, evidence }, index) => (
            <BlurFade key={claim} inView delay={0.1 + index * 0.1}>
              <ClaimEvidenceRow claim={claim} evidence={evidence} />
            </BlurFade>
          ))}
        </div>
      </div>
    </section>
  );
}
