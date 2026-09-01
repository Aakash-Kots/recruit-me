import { Cursor, Record, VideoCamera } from "@phosphor-icons/react/ssr";
import { LandingSectionId } from "@/lib/enums/landing";
import { BlurFade } from "@/shadcn-components/blur-fade";
import { Safari } from "@/shadcn-components/safari";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const CAPTURE_STEPS = [
  { Icon: Cursor, label: "Opens the deployed link" },
  { Icon: Record, label: "Drives the app like a user" },
  { Icon: VideoCamera, label: "Records a short walkthrough" },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function DemoCaptureCopy() {
  return (
    <div>
      <span className="border-primary/40 text-primary inline-flex rounded-full border px-3 py-1 font-mono text-[10px] tracking-widest uppercase">
        Coming next
      </span>
      <h2 className="mt-5 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        See the work, not a description of it.
      </h2>
      <p className="text-muted-foreground mt-4 text-pretty">
        Candidates add links to what they have deployed. An agentic browser
        visits each one, drives the app, and captures screenshots and a short
        video. A recruiter watches the demo working instead of reading a
        paragraph about it.
      </p>

      <ul className="mt-8 space-y-4">
        {CAPTURE_STEPS.map(({ Icon, label }) => (
          <li key={label} className="flex items-center gap-3 text-sm">
            <span className="border-border bg-card flex size-8 items-center justify-center rounded-lg border">
              <Icon className="text-primary size-4" />
            </span>
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Forced-dark spotlight for the phase-two agentic demo capture. */
export function DemoCaptureSection() {
  return (
    <section
      id={LandingSectionId.DemoCapture}
      // Forced dark so this reads as a spotlight regardless of the active theme.
      className="dark bg-background text-foreground scroll-mt-14 px-6 py-24"
    >
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-14 lg:grid-cols-2">
        <BlurFade inView>
          <DemoCaptureCopy />
        </BlurFade>

        <BlurFade inView delay={0.15}>
          <Safari
            url="candidate-demo.vercel.app"
            className="size-full drop-shadow-2xl"
          />
        </BlurFade>
      </div>
    </section>
  );
}
