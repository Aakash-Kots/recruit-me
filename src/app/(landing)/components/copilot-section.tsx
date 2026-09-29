import {
  At,
  Plug,
  ShieldCheck,
  Sparkle,
  UserCircle,
} from "@phosphor-icons/react/ssr";
import { LandingSectionId } from "@/lib/enums/landing";
import { BlurFade } from "@/shadcn-components/blur-fade";
import { TypingAnimation } from "@/shadcn-components/terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CitationChipProps = {
  label: string;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COPILOT_QUESTION =
  "Who on @Backend Engineer checked AI output most carefully?";

/** Milliseconds per typed character in the question. */
const QUESTION_TYPING_MS = 35;

/** Seconds after the question starts typing before the answer lands. */
const ANSWER_DELAY_SECONDS = 2.4;

const COPILOT_POINTS = [
  { Icon: At, label: "@mention candidates, roles and assessments" },
  { Icon: ShieldCheck, label: "Nothing changes until you confirm" },
  { Icon: Plug, label: "Read-only MCP access from Claude Code" },
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function CitationChip({ label }: CitationChipProps) {
  return (
    <span className="border-primary/30 bg-accent/60 text-accent-foreground mx-0.5 inline-flex rounded-full border px-1.5 font-mono text-[10px] leading-4 whitespace-nowrap">
      {label}
    </span>
  );
}

function CopilotCopy() {
  return (
    <div>
      <span className="border-primary/40 text-primary inline-flex rounded-full border px-3 py-1 font-mono text-[11px]">
        Copilot
      </span>
      <h2 className="mt-5 text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
        Ask your hiring anything.
      </h2>
      <p className="text-muted-foreground mt-4 text-pretty">
        One copilot across your whole workspace. It reads your roles,
        candidates, sessions and company context, and cites every fact it
        states. When you ask it to act, it proposes the change and waits for
        you.
      </p>

      <ul className="mt-8 space-y-4">
        {COPILOT_POINTS.map(({ Icon, label }) => (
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

function CopilotAnswer() {
  return (
    <div className="flex gap-2.5">
      <span className="bg-accent text-accent-foreground flex size-6 shrink-0 items-center justify-center rounded-full">
        <Sparkle weight="fill" className="size-3.5" />
      </span>
      <p className="text-sm leading-relaxed">
        <span className="font-semibold">Priya</span> ran the tests before 5 of
        6 commits and rejected 3 agent edits
        <CitationChip label="prompt #7" />
        <CitationChip label="orders.ts:42" />.{" "}
        <span className="font-semibold">Sam</span> committed agent output
        without running it twice
        <CitationChip label="commit a1f3c09" />.
      </p>
    </div>
  );
}

// The buttons are part of the illustration, so they are spans rather than controls.
function CopilotConfirmCard() {
  return (
    <div className="border-border bg-background ml-8 rounded-xl border p-3">
      <span className="text-muted-foreground block font-mono text-[10px] tracking-widest uppercase">
        Proposed action
      </span>
      <span className="mt-1 block text-sm font-medium">
        Set Priya → Shortlisted?
      </span>
      <div aria-hidden className="mt-3 flex gap-2">
        <span className="bg-primary text-primary-foreground rounded-full px-3 py-1 text-xs font-medium">
          Confirm
        </span>
        <span className="border-border text-muted-foreground rounded-full border px-3 py-1 text-xs">
          Cancel
        </span>
      </div>
    </div>
  );
}

function CopilotChatMock() {
  return (
    <div className="border-border bg-card space-y-4 rounded-xl border p-5 shadow-2xl">
      <div className="flex justify-end gap-2.5">
        <div className="bg-muted min-h-9 max-w-[85%] rounded-xl px-3 py-2">
          <TypingAnimation duration={QUESTION_TYPING_MS}>
            {COPILOT_QUESTION}
          </TypingAnimation>
        </div>
        <UserCircle className="text-muted-foreground size-6 shrink-0" />
      </div>
      <BlurFade inView delay={ANSWER_DELAY_SECONDS}>
        <CopilotAnswer />
      </BlurFade>
      <BlurFade inView delay={ANSWER_DELAY_SECONDS + 0.8}>
        <CopilotConfirmCard />
      </BlurFade>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Forced-dark spotlight for the org-wide copilot: cited answers and confirm-before-run actions. */
export function CopilotSection() {
  return (
    <section
      id={LandingSectionId.Copilot}
      // Forced dark so this reads as a spotlight regardless of the active theme.
      className="dark bg-background text-foreground scroll-mt-14 px-6 py-24"
    >
      <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-14 lg:grid-cols-2">
        <BlurFade inView>
          <CopilotCopy />
        </BlurFade>

        <BlurFade inView delay={0.15}>
          <CopilotChatMock />
        </BlurFade>
      </div>
    </section>
  );
}
