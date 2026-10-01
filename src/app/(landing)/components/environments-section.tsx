import {
  Code,
  Files,
  GitBranch,
  Key,
  MagnifyingGlass,
  TerminalWindow,
} from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { LandingSectionId } from "@/lib/enums/landing";
import { cn } from "@/lib/helpers/common/cn";
import { BlurFade } from "@/shadcn-components/blur-fade";
import { TypingAnimation } from "@/shadcn-components/terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WindowChromeProps = {
  label: string;
};

type CodeToken = {
  text: string;
  className?: string;
};

type TerminalLine = {
  text: string;
  typingMs: number;
  className?: string;
};

type TimedTerminalLine = TerminalLine & {
  startMs: number;
};

type EnvironmentCardProps = {
  Icon: Icon;
  title: string;
  body: string;
  chips: string[];
  visual: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const EDITOR_ACTIVITY_ICONS: Icon[] = [Files, MagnifyingGlass, GitBranch];

const EDITOR_FILES = ["src/", "orders.ts", "orders.test.ts", "cursor.ts"];

const EDITOR_TABS = ["orders.ts", "orders.test.ts"];

const STORAGE = "text-mock-syntax-storage";
const CONTROL = "text-mock-syntax-control";
const FUNCTION = "text-mock-syntax-function";
const VARIABLE = "text-mock-syntax-variable";
const TYPE = "text-mock-syntax-type";
const NUMBER = "text-mock-syntax-number";

/** Tokenised by hand in VS Code Dark Modern's TypeScript scopes. */
const EDITOR_CODE_LINES: CodeToken[][] = [
  [
    { text: "export", className: CONTROL },
    { text: " " },
    { text: "async", className: STORAGE },
    { text: " " },
    { text: "function", className: STORAGE },
    { text: " " },
    { text: "listOrders", className: FUNCTION },
    { text: "(" },
    { text: "cursor", className: VARIABLE },
    { text: "?: " },
    { text: "string", className: TYPE },
    { text: ") {" },
  ],
  [
    { text: "  " },
    { text: "const", className: STORAGE },
    { text: " " },
    { text: "page", className: VARIABLE },
    { text: " = " },
    { text: "await", className: CONTROL },
    { text: " " },
    { text: "db", className: VARIABLE },
    { text: "." },
    { text: "orders", className: VARIABLE },
    { text: "." },
    { text: "after", className: FUNCTION },
    { text: "(" },
    { text: "cursor", className: VARIABLE },
    { text: ")." },
    { text: "take", className: FUNCTION },
    { text: "(" },
    { text: "50", className: NUMBER },
    { text: ");" },
  ],
  [
    { text: "  " },
    { text: "return", className: CONTROL },
    { text: " { " },
    { text: "items", className: VARIABLE },
    { text: ": " },
    { text: "page", className: VARIABLE },
    { text: ", " },
    { text: "next", className: VARIABLE },
    { text: ": " },
    { text: "page", className: VARIABLE },
    { text: "." },
    { text: "at", className: FUNCTION },
    { text: "(-" },
    { text: "1", className: NUMBER },
    { text: ")?." },
    { text: "id", className: VARIABLE },
    { text: " };" },
  ],
  [{ text: "}" }],
];

const TERMINAL_LINE_GAP_MS = 250;

const TERMINAL_LINES: TerminalLine[] = [
  { text: "$ git clone git@github.com:acme/assess-priya.git", typingMs: 25 },
  { text: "$ cd assess-priya && claude", typingMs: 40 },
  {
    text: "✻ Welcome to Claude Code",
    typingMs: 20,
    className: "text-mock-claude",
  },
  {
    text: "● Telos capture active: prompts, edits, sub-agents",
    typingMs: 20,
    className: "text-mock-terminal-green",
  },
  {
    text: "> Add cursor pagination to /orders",
    typingMs: 30,
    className: "text-mock-terminal-muted",
  },
];

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

/** Starts each line once the one above has finished typing. */
function scheduleTerminalLines(lines: TerminalLine[]): TimedTerminalLine[] {
  return lines.reduce<TimedTerminalLine[]>((timed, line) => {
    const previous = timed.at(-1);
    const startMs = previous
      ? previous.startMs +
        previous.text.length * previous.typingMs +
        TERMINAL_LINE_GAP_MS
      : 0;
    return [...timed, { ...line, startMs }];
  }, []);
}

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function TrafficLights() {
  return (
    <span className="flex gap-1.5">
      <span className="bg-mock-window-close size-2.5 rounded-full" />
      <span className="bg-mock-window-minimize size-2.5 rounded-full" />
      <span className="bg-mock-window-maximize size-2.5 rounded-full" />
    </span>
  );
}

function EditorTitleBar({ label }: WindowChromeProps) {
  return (
    <div className="border-mock-editor-border bg-mock-editor-chrome flex items-center gap-3 border-b px-3 py-2">
      <TrafficLights />
      <span className="border-mock-editor-border bg-mock-editor text-mock-editor-muted mx-auto rounded-md border px-3 py-0.5 font-mono text-[10px]">
        {label}
      </span>
    </div>
  );
}

function EditorActivityBar() {
  return (
    <div className="border-mock-editor-border bg-mock-editor-chrome flex flex-col items-center gap-3 border-r py-3">
      {EDITOR_ACTIVITY_ICONS.map((ActivityIcon, index) => (
        <ActivityIcon
          key={index}
          className={cn(
            "size-3.5",
            index === 0
              ? "text-mock-editor-foreground"
              : "text-mock-editor-muted",
          )}
        />
      ))}
    </div>
  );
}

function EditorFileTree() {
  return (
    <div className="border-mock-editor-border bg-mock-editor-chrome space-y-1 border-r py-3 max-sm:hidden">
      <span className="text-mock-editor-muted mb-2 block px-3 font-mono text-[9px] tracking-widest uppercase">
        Explorer
      </span>
      {EDITOR_FILES.map((file, index) => (
        <span
          key={file}
          className={cn(
            "block px-3 font-mono text-[10px]",
            index === 1
              ? "bg-mock-editor-border text-mock-editor-foreground"
              : "text-mock-editor-muted",
          )}
        >
          {file}
        </span>
      ))}
    </div>
  );
}

function EditorPane() {
  return (
    <div className="bg-mock-editor flex min-w-0 flex-col">
      <div className="border-mock-editor-border bg-mock-editor-chrome flex border-b">
        {EDITOR_TABS.map((tab, index) => (
          <span
            key={tab}
            className={cn(
              "border-mock-editor-border border-r border-t px-3 py-1 font-mono text-[10px]",
              index === 0
                ? "border-t-mock-editor-accent bg-mock-editor text-mock-editor-foreground"
                : "border-t-transparent text-mock-editor-muted",
            )}
          >
            {tab}
          </span>
        ))}
      </div>
      <pre className="text-mock-editor-foreground flex-1 overflow-hidden p-3 font-mono text-[10px] leading-relaxed">
        {EDITOR_CODE_LINES.map((tokens, index) => (
          <div key={index} className="flex gap-3 whitespace-pre">
            <span
              className={cn(
                "w-3 text-right",
                index === 1
                  ? "text-mock-editor-foreground"
                  : "text-mock-editor-line-number",
              )}
            >
              {index + 12}
            </span>
            <span
              className={cn(
                index === 1 && "bg-mock-editor-selection/60 -mx-1 px-1",
              )}
            >
              {tokens.map((token, tokenIndex) => (
                <span key={tokenIndex} className={token.className}>
                  {token.text}
                </span>
              ))}
            </span>
          </div>
        ))}
      </pre>
      <div className="border-mock-editor-border bg-mock-editor-chrome text-mock-editor-foreground border-t px-3 py-2 font-mono text-[10px]">
        <span className="border-mock-editor-accent mb-1 inline-block border-b text-[9px] tracking-widest uppercase">
          Terminal
        </span>
        <span className="block">
          <span className="text-mock-terminal-green">$ </span>bun test
        </span>
        <span className="text-mock-terminal-green block">✓ 14 passed</span>
      </div>
    </div>
  );
}

function EditorStatusBar() {
  return (
    <div className="border-mock-editor-border bg-mock-editor-chrome text-mock-editor-muted flex items-center justify-between border-t pr-3 font-mono text-[9px]">
      <span className="flex items-center gap-2">
        <span className="bg-mock-editor-accent text-mock-editor-foreground flex items-center px-2 py-1">
          <GitBranch className="size-3" />
        </span>
        main
      </span>
      <span className="flex items-center gap-1.5">
        <span className="bg-mock-terminal-green size-1.5 animate-pulse rounded-full motion-reduce:animate-none" />
        Telos · reporting
      </span>
    </div>
  );
}

// Copies VS Code's Dark Modern theme rather than the site's, so it reads as the real editor.
function EditorMock() {
  return (
    <div className="border-mock-editor-border bg-mock-editor overflow-hidden rounded-xl border shadow-sm">
      <EditorTitleBar label="orders.ts — assess-priya" />
      <div className="grid h-52 grid-cols-[1.75rem_6.5rem_1fr] max-sm:grid-cols-[1.75rem_1fr]">
        <EditorActivityBar />
        <EditorFileTree />
        <EditorPane />
      </div>
      <EditorStatusBar />
    </div>
  );
}

// A black terminal whatever the site theme, since that is what candidates see.
function ClaudeCodeTerminal() {
  return (
    <div className="border-mock-terminal-border bg-mock-terminal text-mock-terminal-foreground overflow-hidden rounded-xl border font-mono shadow-sm">
      <div className="border-mock-terminal-border bg-mock-terminal-chrome flex items-center gap-3 border-b px-3 py-2">
        <TrafficLights />
        <span className="text-mock-terminal-muted mx-auto pr-12 text-[10px]">
          assess-priya — claude
        </span>
      </div>
      <pre className="grid gap-y-1 p-4">
        {scheduleTerminalLines(TERMINAL_LINES).map((line) => (
          <TypingAnimation
            key={line.text}
            duration={line.typingMs}
            delay={line.startMs}
            className={cn("text-xs", line.className)}
          >
            {line.text}
          </TypingAnimation>
        ))}
      </pre>
    </div>
  );
}

function EnvironmentCard({
  Icon,
  title,
  body,
  chips,
  visual,
}: EnvironmentCardProps) {
  return (
    <div className="border-border bg-card flex h-full flex-col rounded-xl border p-6 shadow-sm">
      <div className="flex-1">{visual}</div>
      <div className="mt-6 flex items-center gap-2">
        <Icon className="text-primary size-5" />
        <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
      </div>
      <p className="text-muted-foreground mt-2 text-sm text-pretty">{body}</p>
      <div className="mt-4 flex flex-wrap gap-1.5">
        {chips.map((chip) => (
          <span
            key={chip}
            className="border-border text-muted-foreground rounded-full border px-2.5 py-0.5 font-mono text-[11px]"
          >
            {chip}
          </span>
        ))}
      </div>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Where candidates take an assessment: their own editor and their own Claude Code, both captured. */
export function EnvironmentsSection() {
  return (
    <section
      id={LandingSectionId.Environments}
      className="scroll-mt-14 px-6 py-24"
    >
      <div className="mx-auto max-w-6xl">
        <BlurFade inView>
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
              Their tools, captured.
            </h2>
            <p className="text-muted-foreground mt-4 text-pretty">
              Candidates work in the editor and agent they already use. Capture
              ships inside the assessment repo, and everything lands on one
              answer board.
            </p>
          </div>
        </BlurFade>

        <div className="mt-14 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <BlurFade inView delay={0.1}>
            <EnvironmentCard
              Icon={Code}
              title="Cursor or VS Code"
              body="The Telos extension reports what they do by hand: saves, terminal commands, and how they review each diff. Keystrokes never leave the editor."
              chips={["saves", "terminal commands", "diff review"]}
              visual={<EditorMock />}
            />
          </BlurFade>
          <BlurFade inView delay={0.2}>
            <EnvironmentCard
              Icon={TerminalWindow}
              title="Claude Code in the terminal"
              body="Capture settings ship inside the repo. Any Claude Code session started there reports automatically, including every edit the agent proposed and whether they kept it."
              chips={["committed hooks", "per-edit diffs", "secrets redacted"]}
              visual={<ClaudeCodeTerminal />}
            />
          </BlurFade>
        </div>

        <BlurFade inView delay={0.3}>
          <p className="text-muted-foreground mx-auto mt-8 flex max-w-3xl items-start justify-center gap-2 text-center text-sm text-pretty">
            <Key className="text-primary mt-0.5 size-4 shrink-0" />
            <span>
              <span className="text-foreground font-medium">
                Company-paid AI keys.
              </span>{" "}
              Give each candidate one key with a budget. It stops at the
              deadline, on submit, or once the budget is spent.
            </span>
          </p>
        </BlurFade>
      </div>
    </section>
  );
}
