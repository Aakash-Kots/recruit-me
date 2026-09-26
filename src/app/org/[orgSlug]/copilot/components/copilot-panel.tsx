import { notFound } from "next/navigation";
import { CopilotConversation } from "@/app/org/[orgSlug]/copilot/components/copilot-conversation";
import { ORGANIZATION_MANAGER_ROLES } from "@/lib/constants/organizations";
import { CopilotThreadNotFoundError } from "@/lib/errors/copilot";
import { parseCopilotFocusParam } from "@/lib/helpers/copilot/parse-copilot-focus-param";
import { BreadcrumbTrailSetter } from "@/shared-components/breadcrumb-trail-setter";
import { requireUser } from "@/server/auth";
import { db } from "@/server/db/client";
import { requireWorkspace } from "@/server/organizations";
import { loadCopilotThread } from "@/server/services/copilot/load-copilot-thread";
import { resolveCopilotFocus } from "@/server/services/copilot/resolve-copilot-focus";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotPanelProps = {
  orgSlug: string;
  /** Null on a fresh `/copilot`; the thread is created on its first send. */
  threadId: string | null;
  /** The raw `?focus=` value, parsed and re-resolved against the workspace here. */
  focusParam: string | string[] | undefined;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const COPILOT_BREADCRUMBS = [{ label: "Copilot", href: null }];

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// A thread that is not the viewer's and one that never existed are the same 404,
// which keeps a thread id from revealing that a colleague asked anything.
/** Gates access, loads the thread and pinned focus, and frames the full-bleed copilot. */
export async function CopilotPanel({
  orgSlug,
  threadId,
  focusParam,
}: CopilotPanelProps) {
  const workspace = await requireWorkspace(orgSlug);

  const [user, initialThread, initialFocus] = await Promise.all([
    requireUser(),
    threadId === null
      ? null
      : loadCopilotThread({
          organizationId: workspace.organizationId,
          userId: workspace.userId,
          threadId,
        }).catch((error: unknown) => {
          if (error instanceof CopilotThreadNotFoundError) notFound();
          throw error;
        }),
    resolveCopilotFocus({
      organizationId: workspace.organizationId,
      refs: parseCopilotFocusParam(focusParam),
      database: db,
    }),
  ]);

  return (
    <div
      data-layout="full-bleed"
      className="flex h-[calc(100svh-3.25rem)] flex-col"
    >
      <BreadcrumbTrailSetter items={COPILOT_BREADCRUMBS} />
      {/* Keyed by thread so opening another from History always starts a clean
          reducer and socket, whatever the router decides to reuse. */}
      <CopilotConversation
        key={threadId ?? "new"}
        organizationId={workspace.organizationId}
        orgSlug={orgSlug}
        initialThread={initialThread}
        initialFocus={initialFocus}
        firstName={user.name.trim().split(/\s+/)[0] ?? user.name}
        canReadAllThreads={ORGANIZATION_MANAGER_ROLES.includes(workspace.role)}
      />
    </div>
  );
}
