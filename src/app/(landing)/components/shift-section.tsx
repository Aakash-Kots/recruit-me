import { ArrowRight, ClipboardText, Pulse } from "@phosphor-icons/react/ssr";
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
  { claim: "Tests pass", evidence: "bun test run 6× · first green at 00:41" },
  {
    claim: "Clean, well-structured code",
    evidence: "3 agent edits rejected · 2 rewritten by hand",
  },
  {
    claim: "Solved it in 3 hours",
    evidence: "14 prompts · 4 commits · steady increments",
  },
  {
    claim: "Used AI responsibly",
    evidence: "Checked the agent's output before every commit",
  },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function ShiftHeading() {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        The code isn&apos;t the signal anymore. The process is.
      </h2>
      <p className="text-muted-foreground mt-4 text-pretty">
        Any candidate&apos;s agent can produce working code. You&apos;re hiring
        for how they got there: what they asked for, what they checked, and
        what they changed.
      </p>
    </div>
  );
}

function ClaimEvidenceColumnLabels() {
  return (
    <div className="text-muted-foreground grid grid-cols-1 gap-3 text-xs font-medium tracking-wide uppercase sm:grid-cols-[1fr_auto_1fr]">
      <span className="flex items-center gap-2">
        <ClipboardText className="size-3.5" />
        What a take-home tells you today
      </span>
      <span className="hidden w-4 sm:block" />
      <span className="text-primary flex items-center gap-2">
        <Pulse className="size-3.5" />
        What recruit-me shows you
      </span>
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

/** Contrasts what a take-home outcome claims with what the captured session shows. */
export function ShiftSection() {
  return (
    <section id={LandingSectionId.Why} className="scroll-mt-14 px-6 py-24">
      <div className="mx-auto max-w-4xl">
        <BlurFade inView>
          <ShiftHeading />
        </BlurFade>

        <div className="mt-12 space-y-3">
          <ClaimEvidenceColumnLabels />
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
