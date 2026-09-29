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
import { Terminal, TypingAnimation } from "@/shadcn-components/terminal";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WindowChromeProps = {
  label: string;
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

const EDITOR_CODE_LINES = [
  "export async function listOrders(cursor?: string) {",
  "  const page = await db.orders.after(cursor).take(50);",
  "  return { items: page, next: page.at(-1)?.id };",
  "}",
];

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function WindowChrome({ label }: WindowChromeProps) {
  return (
    <div className="border-border flex items-center gap-3 border-b px-3 py-2">
      <span className="flex gap-1.5">
        <span className="bg-muted-foreground/30 size-2 rounded-full" />
        <span className="bg-muted-foreground/30 size-2 rounded-full" />
        <span className="bg-muted-foreground/30 size-2 rounded-full" />
      </span>
      <span className="bg-muted text-muted-foreground mx-auto rounded-md px-3 py-0.5 font-mono text-[10px]">
        {label}
      </span>
    </div>
  );
}

function EditorActivityBar() {
  return (
    <div className="border-border bg-muted/40 flex flex-col items-center gap-3 border-r py-3">
      {EDITOR_ACTIVITY_ICONS.map((ActivityIcon, index) => (
        <ActivityIcon
          key={index}
          className={cn(
            "size-3.5",
            index === 0 ? "text-foreground" : "text-muted-foreground/60",
          )}
        />
      ))}
    </div>
  );
}

function EditorFileTree() {
  return (
    <div className="border-border space-y-1 border-r p-3 max-sm:hidden">
      <span className="text-muted-foreground mb-2 block font-mono text-[9px] tracking-widest uppercase">
        Explorer
      </span>
      {EDITOR_FILES.map((file, index) => (
        <span
          key={file}
          className={cn(
            "block font-mono text-[10px]",
            index === 1 ? "text-foreground" : "text-muted-foreground",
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
    <div className="flex min-w-0 flex-col">
      <div className="border-border flex border-b">
        {EDITOR_TABS.map((tab, index) => (
          <span
            key={tab}
            className={cn(
              "px-3 py-1 font-mono text-[10px]",
              index === 0
                ? "border-primary border-b"
                : "text-muted-foreground",
            )}
          >
            {tab}
          </span>
        ))}
      </div>
      <pre className="flex-1 overflow-hidden p-3 font-mono text-[10px] leading-relaxed">
        {EDITOR_CODE_LINES.map((line, index) => (
          <div key={line} className="flex gap-3 whitespace-pre">
            <span className="text-muted-foreground/60 w-3 text-right">
              {index + 12}
            </span>
            <span className={cn(index === 1 && "bg-accent/60 -mx-1 px-1")}>
              {line}
            </span>
          </div>
        ))}
      </pre>
      <div className="border-border bg-muted/40 border-t px-3 py-2 font-mono text-[10px]">
        <span className="text-muted-foreground block text-[9px] tracking-widest uppercase">
          Terminal
        </span>
        <span className="text-muted-foreground">$ </span>bun test
        <span className="text-primary block">✓ 14 passed</span>
      </div>
    </div>
  );
}

function EditorStatusBar() {
  return (
    <div className="border-border bg-muted/40 text-muted-foreground flex items-center justify-between border-t px-3 py-1 font-mono text-[9px]">
      <span className="flex items-center gap-1">
        <GitBranch className="size-3" />
        main
      </span>
      <span className="text-primary flex items-center gap-1.5">
        <span className="bg-primary size-1.5 animate-pulse rounded-full motion-reduce:animate-none" />
        recruit-me · reporting
      </span>
    </div>
  );
}

// Drawn in markup rather than screenshotted, so it follows the active theme.
function EditorMock() {
  return (
    <div className="border-border bg-background overflow-hidden rounded-xl border shadow-sm">
      <WindowChrome label="orders.ts — assess-priya" />
      <div className="grid h-52 grid-cols-[1.75rem_6.5rem_1fr] max-sm:grid-cols-[1.75rem_1fr]">
        <EditorActivityBar />
        <EditorFileTree />
        <EditorPane />
      </div>
      <EditorStatusBar />
    </div>
  );
}

function ClaudeCodeTerminal() {
  return (
    <Terminal className="h-auto max-h-none max-w-none text-xs shadow-sm">
      <TypingAnimation duration={25}>
        $ git clone git@github.com:acme/assess-priya.git
      </TypingAnimation>
      <TypingAnimation duration={40}>$ cd assess-priya && claude</TypingAnimation>
      <TypingAnimation duration={20} className="text-primary">
        ● recruit-me capture active: prompts, edits, sub-agents
      </TypingAnimation>
      <TypingAnimation duration={30} className="text-muted-foreground">
        &gt; Add cursor pagination to /orders
      </TypingAnimation>
    </Terminal>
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
              Candidates work in the editor and agent they already use.
              Capture ships inside the assessment repo, and everything lands
              on one answer board.
            </p>
          </div>
        </BlurFade>

        <div className="mt-14 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <BlurFade inView delay={0.1}>
            <EnvironmentCard
              Icon={Code}
              title="Cursor or VS Code"
              body="The recruit-me extension reports what they do by hand: saves, terminal commands, and how they review each diff. Keystrokes never leave the editor."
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
