import { Card, CardContent } from "@/shadcn-components/card";
import { MarkdownContent } from "@/shared-components/markdown-content";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentBriefPanelProps = {
  briefTitle: string;
  briefVersion: number;
  body: string;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The version is stated rather than assumed: only the rubric is stored per
// generation, so a brief edited after issue shows its current prose beside the
// version the scores were written against.
/** The brief a reviewer scores against, beside the rubric version it was issued at. */
export function AssessmentBriefPanel({
  briefTitle,
  briefVersion,
  body,
}: AssessmentBriefPanelProps) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-sm font-medium">{briefTitle}</h2>
          <span className="text-muted-foreground font-mono text-xs">
            rubric v{briefVersion}
          </span>
        </div>
        <div className="max-w-prose">
          <MarkdownContent content={body} />
        </div>
      </CardContent>
    </Card>
  );
}
