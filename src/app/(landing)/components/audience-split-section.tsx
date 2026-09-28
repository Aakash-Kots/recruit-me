import Link from "next/link";
import { Buildings, Check, UserCircle } from "@phosphor-icons/react/ssr";
import { LandingSectionId } from "@/lib/enums/landing";
import { AppRoute } from "@/lib/enums/routes";
import { BlurFade } from "@/shadcn-components/blur-fade";
import { Button } from "@/shadcn-components/button";
import { PrimaryCtaButton } from "@/shared-components/primary-cta-button";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AudienceCardProps = {
  Icon: React.ElementType;
  eyebrow: string;
  heading: string;
  points: string[];
  cta: string;
  href: string;
  isPrimary: boolean;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const AUDIENCES: AudienceCardProps[] = [
  {
    Icon: UserCircle,
    eyebrow: "For candidates",
    heading: "Stop rewriting your résumé.",
    points: [
      "Connect GitHub once and your profile stays current",
      "Add links to what you shipped, not descriptions of it",
      "Curate exactly what a recruiter sees",
    ],
    cta: "Build my profile",
    href: `#${LandingSectionId.Features}`,
    isPrimary: true,
  },
  {
    Icon: Buildings,
    eyebrow: "For businesses",
    heading: "Stop reading résumés.",
    points: [
      "Evaluate on commit history, not self-assessment",
      "Watch a recorded walkthrough of a candidate's work",
      "Shortlist from evidence and reach out with context",
    ],
    cta: "Create a workspace",
    href: AppRoute.OrgNew,
    isPrimary: false,
  },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function AudienceCard({
  Icon,
  eyebrow,
  heading,
  points,
  cta,
  href,
  isPrimary,
}: AudienceCardProps) {
  return (
    <div className="border-border bg-card hover:border-primary/40 group relative flex flex-col rounded-xl border p-8 transition-colors">
      <Icon className="text-primary size-8" />
      <span className="text-muted-foreground mt-6 font-mono text-xs tracking-widest uppercase">
        {eyebrow}
      </span>
      <h3 className="mt-2 text-2xl font-semibold tracking-tight">{heading}</h3>

      <ul className="text-muted-foreground mt-6 flex-1 space-y-3 text-sm">
        {points.map((point) => (
          <li key={point} className="flex items-start gap-2.5">
            <Check
              weight="bold"
              className="text-primary mt-0.5 size-4 shrink-0"
            />
            {point}
          </li>
        ))}
      </ul>

      {isPrimary ? (
        <PrimaryCtaButton className="mt-8 w-full" asChild>
          <Link href={href}>{cta}</Link>
        </PrimaryCtaButton>
      ) : (
        <Button className="mt-8 w-full" variant="outline" asChild>
          <Link href={href}>{cta}</Link>
        </Button>
      )}
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Splits the pitch into the candidate and business experiences. */
export function AudienceSplitSection() {
  return (
    <section
      id={LandingSectionId.Audiences}
      className="scroll-mt-14 px-6 py-24"
    >
      <div className="mx-auto max-w-5xl">
        <BlurFade inView>
          <h2 className="mx-auto max-w-2xl text-center text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            One app, two experiences.
          </h2>
        </BlurFade>

        <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-2">
          {AUDIENCES.map((audience, index) => (
            <BlurFade key={audience.eyebrow} inView delay={0.1 + index * 0.12}>
              <AudienceCard {...audience} />
            </BlurFade>
          ))}
        </div>
      </div>
    </section>
  );
}
