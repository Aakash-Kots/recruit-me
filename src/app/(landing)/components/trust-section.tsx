import { Check, Minus } from "@phosphor-icons/react/ssr";
import { LandingSectionId } from "@/lib/enums/landing";
import { cn } from "@/lib/helpers/common/cn";
import { BlurFade } from "@/shadcn-components/blur-fade";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type VisibilityListProps = {
  title: string;
  items: string[];
  isSeen: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

// Paraphrases the candidate-facing visibility disclosures in `ASSESSMENT_VISIBILITY_DISCLOSURES`.
const SEEN_ITEMS = [
  "Prompts, agent replies and the tools the agent ran",
  "Every edit the agent proposed, and whether they kept it",
  "Terminal command lines, never their output, with secrets removed",
  "Commits and pushes to the assessment repo",
  "Screen and microphone from Start to submit, only if the assessment records",
];

const NOT_SEEN_ITEMS = [
  "Keystrokes, or anything outside the assessment repo",
  "The model's private reasoning",
  "Their Claude account, billing or credentials",
  "Anything after they submit",
];

const TRUST_CHIPS = [
  "disclosure accepted before starting",
  "versioned, so the terms never shift",
  "secrets redacted",
  "recordings expire automatically",
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function VisibilityList({ title, items, isSeen }: VisibilityListProps) {
  const Icon = isSeen ? Check : Minus;

  return (
    <div className="border-border bg-card h-full rounded-xl border p-6 shadow-sm">
      <h3 className="font-semibold tracking-tight">{title}</h3>
      <ul className="mt-4 space-y-3">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-3 text-sm">
            <Icon
              weight="bold"
              className={cn(
                "mt-0.5 size-4 shrink-0",
                isSeen ? "text-primary" : "text-muted-foreground",
              )}
            />
            <span className={cn(!isSeen && "text-muted-foreground")}>
              {item}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** What the company sees of a candidate's session, and what it never does. */
export function TrustSection() {
  return (
    <section
      id={LandingSectionId.Trust}
      className="bg-muted/30 border-border scroll-mt-14 border-y px-6 py-24"
    >
      <div className="mx-auto max-w-5xl">
        <BlurFade inView>
          <div className="mx-auto max-w-2xl text-center">
            <span className="text-primary font-mono text-xs tracking-widest uppercase">
              Trust
            </span>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Transparent by design.
            </h2>
            <p className="text-muted-foreground mt-4 text-pretty">
              Before they start, candidates read exactly what is captured and
              what isn&apos;t. Nothing is recorded until they accept.
            </p>
          </div>
        </BlurFade>

        <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2">
          <BlurFade inView delay={0.1}>
            <VisibilityList title="What you see" items={SEEN_ITEMS} isSeen />
          </BlurFade>
          <BlurFade inView delay={0.2}>
            <VisibilityList
              title="What you never see"
              items={NOT_SEEN_ITEMS}
              isSeen={false}
            />
          </BlurFade>
        </div>

        <BlurFade inView delay={0.3}>
          <div className="mt-8 flex flex-wrap justify-center gap-2">
            {TRUST_CHIPS.map((chip) => (
              <span
                key={chip}
                className="border-border bg-background text-muted-foreground rounded-full border px-3 py-1 font-mono text-[11px]"
              >
                {chip}
              </span>
            ))}
          </div>
        </BlurFade>
      </div>
    </section>
  );
}
