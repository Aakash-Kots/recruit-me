import type { Icon } from "@phosphor-icons/react";
import { Eye, EyeSlash } from "@phosphor-icons/react/ssr";
import { ASSESSMENT_CONNECTED_TOOLS_NOTICE } from "@/lib/constants/assessments";
import { ListBoxHeaderVariant } from "@/lib/enums/list-box";
import type { AssessmentVisibilityDisclosure as AssessmentVisibilityDisclosureEntry } from "@/lib/types/assessments";
import { ListBox, ListBoxHeader, ListBoxRows } from "@/shared-components/list-box";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AssessmentVisibilityDisclosureProps = {
  workspaceName: string;
  /** The entry the assessment's environment and stamped version resolve to. */
  disclosure: AssessmentVisibilityDisclosureEntry;
  /** Defaults to what the workspace will see of the assessment itself. */
  title?: string;
};

type DisclosureSectionProps = {
  icon: Icon;
  title: string;
  lines: readonly string[];
};

// /////////////////////////////////////////////
/* Sub-components */
// /////////////////////////////////////////////

function DisclosureSection({ icon: IconComponent, title, lines }: DisclosureSectionProps) {
  return (
    <div className="flex flex-col gap-2 px-4 py-3">
      <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
        <IconComponent aria-hidden className="size-3.5" />
        {title}
      </span>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        {lines.map((line) => (
          <li key={line} className="text-pretty">
            {line}
          </li>
        ))}
      </ul>
    </div>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// The same wording the candidate accepts is what the company reads while
// writing the brief, so nobody discovers the terms of the deal separately.
/** What the company will and will not see of a candidate's assessment work. */
export function AssessmentVisibilityDisclosure({
  workspaceName,
  disclosure,
  title = `What ${workspaceName} will see`,
}: AssessmentVisibilityDisclosureProps) {
  return (
    <ListBox>
      <ListBoxHeader
        variant={ListBoxHeaderVariant.Title}
        title={title}
      />
      <ListBoxRows>
        <DisclosureSection icon={Eye} title="Shared" lines={disclosure.seen} />
        <DisclosureSection
          icon={EyeSlash}
          title="Not shared"
          lines={disclosure.notSeen}
        />
        <p className="text-muted-foreground px-4 py-3 text-sm text-pretty">
          {ASSESSMENT_CONNECTED_TOOLS_NOTICE}
        </p>
      </ListBoxRows>
    </ListBox>
  );
}
