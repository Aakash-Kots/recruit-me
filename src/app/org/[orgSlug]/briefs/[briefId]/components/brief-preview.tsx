import { resolveEnvironmentDisclosureVersion } from "@/lib/helpers/assessments/resolve-environment-disclosure-version";
import { resolveVisibilityDisclosure } from "@/lib/helpers/assessments/resolve-visibility-disclosure";
import type { AssessmentBriefDetail } from "@/lib/types/assessments";
import { Badge } from "@/shadcn-components/badge";
import { Card, CardContent } from "@/shadcn-components/card";
import { AssessmentVisibilityDisclosure } from "@/shared-components/assessment-visibility-disclosure";
import { MarkdownContent } from "@/shared-components/markdown-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type BriefPreviewProps = {
  workspaceName: string;
  detail: AssessmentBriefDetail;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The saved body, not the editor's buffer: "what the candidate will see" ought
// to mean what is actually stored, and it keeps the Markdown parser on the
// server. Saving refreshes the page, which is what updates this.
/** The brief as the candidate reads it, disclosure included. */
export function BriefPreview({ workspaceName, detail }: BriefPreviewProps) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-muted-foreground text-sm font-medium">
        What the candidate will see
      </h2>

      <Card>
        <CardContent className="flex flex-col gap-3">
          <span className="text-muted-foreground text-xs">{workspaceName}</span>
          <h3 className="text-lg font-semibold tracking-tight">
            {detail.brief.title}
          </h3>
          <span className="text-muted-foreground font-mono text-xs">
            ~{detail.brief.expectedHours} hours of work ·{" "}
            {detail.brief.deadlineDays} days to submit
          </span>

          {detail.brief.stackTags.length === 0 ? null : (
            <div className="flex flex-wrap gap-1.5">
              {detail.brief.stackTags.map((tag) => (
                <Badge key={tag} variant="outline">
                  {tag}
                </Badge>
              ))}
            </div>
          )}

          {detail.body.trim() === "" ? (
            <p className="text-muted-foreground text-sm">Nothing written yet.</p>
          ) : (
            <MarkdownContent content={detail.body} />
          )}

          <p className="text-muted-foreground text-sm text-pretty">
            Using AI tools is expected. The rubric asks about your reasoning, so
            be ready to explain the choices behind what you submit.
          </p>
        </CardContent>
      </Card>

      <AssessmentVisibilityDisclosure
        workspaceName={workspaceName}
        disclosure={resolveVisibilityDisclosure(
          resolveEnvironmentDisclosureVersion(detail.brief.environment),
        )}
      />
    </div>
  );
}
