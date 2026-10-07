import type { ReactNode } from "react";
import {
  KitAvatarsSection,
  KitButtonsSection,
  KitGlassIconButtonsSection,
  KitMarksSection,
} from "@/app/dev/kit/components/kit-controls-preview";
import { KitCopilotActionsSection } from "@/app/dev/kit/components/kit-copilot-actions-preview";
import {
  KitBreadcrumbSection,
  KitPageHeaderSection,
  KitTerminalLogSection,
} from "@/app/dev/kit/components/kit-detail-preview";
import { KitAlertBannerSection } from "@/app/dev/kit/components/kit-feedback-preview";
import { KitFilterBarSection } from "@/app/dev/kit/components/kit-filter-bar-preview";
import {
  KitEmptyStateSection,
  KitGlassmorphicCardSection,
  KitListBoxSection,
  KitMetricTileGridSection,
  KitSkeletonRowsSection,
} from "@/app/dev/kit/components/kit-list-preview";
import { KitSection } from "@/app/dev/kit/components/kit-section";
import { KitSectionNav } from "@/app/dev/kit/components/kit-section-nav";
import { KitSegmentedControlSection } from "@/app/dev/kit/components/kit-segmented-control-preview";
import {
  KitColorRuleSection,
  KitStatusDotsSection,
  KitStatusLabelsSection,
} from "@/app/dev/kit/components/kit-status-preview";
import { KitThemeSelector } from "@/app/dev/kit/components/kit-theme-selector";
import type { KitNavGroup } from "@/lib/types/dev-kit";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type KitSectionEntry = {
  id: string;
  title: string;
  filePath: string;
  content: ReactNode;
};

type KitSectionGroup = {
  title: string;
  sections: KitSectionEntry[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const KIT_SECTION_GROUPS: KitSectionGroup[] = [
  {
    title: "Foundations",
    sections: [
      {
        id: "theme",
        title: "Theme",
        filePath: "src/app/dev/kit/components/kit-theme-selector.tsx",
        content: <KitThemeSelector />,
      },
      {
        id: "colour-rule",
        title: "Colour rule and status tokens",
        filePath: "src/shared-components/status-label.tsx",
        content: <KitColorRuleSection />,
      },
      {
        id: "status-labels",
        title: "Status labels by domain",
        filePath: "src/shared-components/status-label.tsx",
        content: <KitStatusLabelsSection />,
      },
      {
        id: "status-dots",
        title: "Status dots",
        filePath: "src/shared-components/status-dot.tsx",
        content: <KitStatusDotsSection />,
      },
    ],
  },
  {
    title: "Controls",
    sections: [
      {
        id: "buttons",
        title: "Buttons",
        filePath: "src/shadcn-components/button.tsx",
        content: <KitButtonsSection />,
      },
      {
        id: "glass-icon-buttons",
        title: "Glass icon buttons",
        filePath: "src/shared-components/glass-icon-button.tsx",
        content: <KitGlassIconButtonsSection />,
      },
      {
        id: "segmented-control",
        title: "Segmented control",
        filePath: "src/shared-components/segmented-control.tsx",
        content: <KitSegmentedControlSection />,
      },
      {
        id: "filter-bar",
        title: "Filter bar",
        filePath: "src/shared-components/filter-bar.tsx",
        content: <KitFilterBarSection />,
      },
    ],
  },
  {
    title: "Lists and data",
    sections: [
      {
        id: "list-box",
        title: "List box",
        filePath: "src/shared-components/list-box.tsx",
        content: <KitListBoxSection />,
      },
      {
        id: "empty-state",
        title: "Empty state",
        filePath: "src/shared-components/empty-state.tsx",
        content: <KitEmptyStateSection />,
      },
      {
        id: "skeleton-rows",
        title: "Skeleton rows",
        filePath: "src/shared-components/skeleton-rows.tsx",
        content: <KitSkeletonRowsSection />,
      },
      {
        id: "metric-tile-grid",
        title: "Metric tile grid",
        filePath: "src/shared-components/metric-tile-grid.tsx",
        content: <KitMetricTileGridSection />,
      },
      {
        id: "glassmorphic-card",
        title: "Glassmorphic card",
        filePath: "src/shared-components/glassmorphic-card.tsx",
        content: <KitGlassmorphicCardSection />,
      },
    ],
  },
  {
    title: "Feedback",
    sections: [
      {
        id: "alert-banner",
        title: "Alert banner",
        filePath: "src/shared-components/alert-banner.tsx",
        content: <KitAlertBannerSection />,
      },
      {
        id: "terminal-log-box",
        title: "Terminal log box",
        filePath: "src/shared-components/terminal-log-box.tsx",
        content: <KitTerminalLogSection />,
      },
    ],
  },
  {
    title: "Page chrome",
    sections: [
      {
        id: "page-header",
        title: "Page header",
        filePath: "src/shared-components/page-header.tsx",
        content: <KitPageHeaderSection />,
      },
      {
        id: "breadcrumb-trail",
        title: "Breadcrumb trail",
        filePath: "src/shared-components/breadcrumb-trail.tsx",
        content: <KitBreadcrumbSection />,
      },
    ],
  },
  {
    title: "Identity",
    sections: [
      {
        id: "avatars",
        title: "Avatars",
        filePath: "src/shared-components/user-avatar.tsx",
        content: <KitAvatarsSection />,
      },
      {
        id: "marks",
        title: "Workspace and brand marks",
        filePath: "src/shared-components/workspace-mark.tsx",
        content: <KitMarksSection />,
      },
    ],
  },
  {
    title: "Copilot",
    sections: [
      {
        id: "copilot-action-cards",
        title: "Copilot action cards",
        filePath:
          "src/app/org/[orgSlug]/copilot/components/copilot-action-card.tsx",
        content: <KitCopilotActionsSection />,
      },
    ],
  },
];

const KIT_NAV_GROUPS: KitNavGroup[] = KIT_SECTION_GROUPS.map((group) => ({
  title: group.title,
  links: group.sections.map(({ id, title }) => ({ id, title })),
}));

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Every shared kit component in one page, rendered against fixture data for visual QA. */
export function KitPreview() {
  return (
    <div className="mx-auto flex max-w-7xl items-start gap-10 px-4 py-8 sm:px-6">
      <KitSectionNav groups={KIT_NAV_GROUPS} />
      <div className="flex min-w-0 flex-1 flex-col gap-10">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Component kit
          </h1>
          <p className="text-sm text-muted-foreground">
            Dev-only preview of shared components against fixture data. Not
            shipped to production.
          </p>
        </header>
        {KIT_SECTION_GROUPS.flatMap((group) => group.sections).map(
          (section) => (
            <KitSection
              key={section.id}
              id={section.id}
              filePath={section.filePath}
              title={section.title}
            >
              {section.content}
            </KitSection>
          ),
        )}
      </div>
    </div>
  );
}
