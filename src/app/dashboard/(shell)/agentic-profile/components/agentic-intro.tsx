import { PageHeader } from "@/shared-components/page-header";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Static, so the loading skeleton renders it for real.
/** The page header and the one paragraph that says what this page collects and who sees it. */
export function AgenticIntro() {
  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Agentic profile"
        meta="Private to you while we're only collecting."
      />
      <p className="text-muted-foreground max-w-[70ch] text-sm text-pretty">
        Connect Claude Code on your machine and we&apos;ll keep a private record
        of how you work with AI agents, starting with the history already on
        your computer.{" "}
        <strong className="text-foreground font-semibold">
          Nobody else can see it yet.
        </strong>{" "}
        You choose which projects are kept, and you can delete everything at any
        time.
      </p>
    </div>
  );
}
