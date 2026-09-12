import type { ReactNode } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { WorkbenchHeader } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/workbench-header";
import { WorkbenchTelemetryProvider } from "@/app/dashboard/(workbench)/assessments/[assessmentId]/workbench/components/workbench-telemetry";
import {
  AssessmentEnvironment,
  AssessmentStatus,
} from "@/lib/enums/assessments";
import { AssessmentNotFoundError } from "@/lib/errors/assessments";
import { AppRoute } from "@/lib/enums/routes";
import { Toaster } from "@/shadcn-components/sonner";
import { requireUser } from "@/server/auth";
import { loadWorkbench } from "@/server/services/workbench/load-workbench";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WorkbenchLayoutProps = {
  children: ReactNode;
  params: Promise<{ assessmentId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Workbench · recruit-me" };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Full viewport rather than the dashboard shell: the panes size themselves off
// the window, and a scrolling page under them would fight the resize handles.
/** The workbench frame: a gate, a thin header, and the panes below it. */
export default async function WorkbenchLayout({
  children,
  params,
}: WorkbenchLayoutProps) {
  const { assessmentId } = await params;
  const user = await requireUser();

  const view = await loadWorkbench({ userId: user.id, assessmentId }).catch(
    (error: unknown) => {
      if (error instanceof AssessmentNotFoundError) return null;
      throw error;
    },
  );

  // Someone else's assessment, a local one, and one that is not in progress all
  // land on the detail page rather than on an explanation of what went wrong.
  if (
    view === null ||
    view.environment !== AssessmentEnvironment.Workbench ||
    view.status !== AssessmentStatus.InProgress
  ) {
    redirect(`${AppRoute.Assessments}/${assessmentId}`);
  }

  return (
    <WorkbenchTelemetryProvider assessmentId={view.assessmentId}>
      <div className="flex h-dvh flex-col overflow-hidden">
        <WorkbenchHeader view={view} />
        <div className="min-h-0 flex-1">{children}</div>
        <Toaster />
      </div>
    </WorkbenchTelemetryProvider>
  );
}
