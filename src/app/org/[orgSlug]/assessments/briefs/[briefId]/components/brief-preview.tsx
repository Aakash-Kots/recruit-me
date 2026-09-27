import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import { StatusTone } from "@/lib/enums/status";
import type { AssessmentBriefDetail } from "@/lib/types/assessments";
import { ListBox, ListBoxHeader } from "@/shared-components/list-box";
import { MarkdownContent } from "@/shared-components/markdown-content";
import { StatusLabel } from "@/shared-components/status-label";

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
// server. Saving refreshes the page, which is what updates this. The time budget
// and the disclosure depend on the role that sends it, so they are left out.
/** The brief as the candidate reads it. */
export function BriefPreview({ workspaceName, detail }: BriefPreviewProps) {
  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title="What the candidate will see"
      />

      <p className="border-border text-muted-foreground border-b px-4 py-2 text-xs">
        Showing the last saved version
      </p>

      <div className="flex flex-col gap-3 p-4">
        <span className="text-muted-foreground text-xs">{workspaceName}</span>
        <h3 className="text-lg font-semibold tracking-tight">
          {detail.brief.title}
        </h3>
        {detail.brief.stackTags.length === 0 ? null : (
          <div className="flex flex-wrap gap-1.5">
            {detail.brief.stackTags.map((tag) => (
              <StatusLabel key={tag} tone={StatusTone.Gray} label={tag} />
            ))}
          </div>
        )}

        <div className="border-border border-t pt-3">
          {detail.body.trim() === "" ? (
            <p className="text-muted-foreground text-sm">
              Nothing written yet.
            </p>
          ) : (
            <MarkdownContent content={detail.body} />
          )}
        </div>

        <p className="text-muted-foreground text-sm text-pretty">
          Using AI tools is expected. How you work with them counts, so be
          ready to explain the choices behind what you submit.
        </p>
      </div>
    </ListBox>
  );
}
