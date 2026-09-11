import { Eye, EyeSlash } from "@phosphor-icons/react/ssr";
import type { AssessmentVisibilityDisclosure as AssessmentVisibilityDisclosureEntry } from "@/lib/types/assessments";
import { Card, CardContent } from "@/shadcn-components/card";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentVisibilityDisclosureProps = {
  workspaceName: string;
  /** The entry the assessment's environment and stamped version resolve to. */
  disclosure: AssessmentVisibilityDisclosureEntry;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The same wording the candidate accepts is what the company reads while
// writing the brief, so nobody discovers the terms of the deal separately.
/** What the company will and will not see of a candidate's assessment work. */
export function AssessmentVisibilityDisclosure({
  workspaceName,
  disclosure,
}: AssessmentVisibilityDisclosureProps) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-4">
        <h2 className="text-sm font-medium">What {workspaceName} will see</h2>

        <div className="flex flex-col gap-2">
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <Eye aria-hidden className="size-3.5" />
            Shared
          </span>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {disclosure.seen.map((line) => (
              <li key={line} className="text-pretty">
                {line}
              </li>
            ))}
          </ul>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
            <EyeSlash aria-hidden className="size-3.5" />
            Not shared
          </span>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {disclosure.notSeen.map((line) => (
              <li key={line} className="text-pretty">
                {line}
              </li>
            ))}
          </ul>
        </div>
      </CardContent>
    </Card>
  );
}
