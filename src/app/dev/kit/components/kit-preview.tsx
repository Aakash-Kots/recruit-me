import {
  KitAvatarsSection,
  KitButtonsSection,
  KitGlassIconButtonsSection,
  KitMarksSection,
} from "@/app/dev/kit/components/kit-controls-preview";
import {
  KitBreadcrumbSection,
  KitPageHeaderSection,
  KitTerminalLogSection,
  KitTimelineSection,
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
import { KitSegmentedControlSection } from "@/app/dev/kit/components/kit-segmented-control-preview";
import {
  KitColorRuleSection,
  KitStatusDotsSection,
  KitStatusLabelsSection,
} from "@/app/dev/kit/components/kit-status-preview";
import { KitThemeSelector } from "@/app/dev/kit/components/kit-theme-selector";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Every shared kit component in one page, rendered against fixture data for visual QA. */
export function KitPreview() {
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-10 px-4 py-8 sm:px-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Component kit</h1>
        <p className="text-sm text-muted-foreground">
          Dev-only preview of every shared component against fixture data, matching the storyboard&apos;s{" "}
          <code className="font-mono">#kit</code> order. Not shipped to production.
        </p>
      </header>

      <KitSection filePath="src/app/dev/kit/components/kit-theme-selector.tsx" title="Theme">
        <KitThemeSelector />
      </KitSection>

      <KitSection filePath="src/shared-components/status-label.tsx" title="Colour rule and status tokens">
        <KitColorRuleSection />
      </KitSection>

      <KitSection filePath="src/shared-components/status-label.tsx" title="Status labels by domain">
        <KitStatusLabelsSection />
      </KitSection>

      <KitSection filePath="src/shared-components/status-dot.tsx" title="Status dots">
        <KitStatusDotsSection />
      </KitSection>

      <KitSection filePath="src/shadcn-components/button.tsx" title="Buttons">
        <KitButtonsSection />
      </KitSection>

      <KitSection filePath="src/shared-components/glass-icon-button.tsx" title="Glass icon buttons">
        <KitGlassIconButtonsSection />
      </KitSection>

      <KitSection filePath="src/shared-components/segmented-control.tsx" title="Segmented control">
        <KitSegmentedControlSection />
      </KitSection>

      <KitSection filePath="src/shared-components/list-box.tsx" title="List box">
        <KitListBoxSection />
      </KitSection>

      <KitSection filePath="src/shared-components/empty-state.tsx" title="Empty state">
        <KitEmptyStateSection />
      </KitSection>

      <KitSection filePath="src/shared-components/skeleton-rows.tsx" title="Skeleton rows">
        <KitSkeletonRowsSection />
      </KitSection>

      <KitSection filePath="src/shared-components/alert-banner.tsx" title="Alert banner">
        <KitAlertBannerSection />
      </KitSection>

      <KitSection filePath="src/shared-components/timeline.tsx" title="Timeline and metadata sidebar">
        <KitTimelineSection />
      </KitSection>

      <KitSection filePath="src/shared-components/filter-bar.tsx" title="Filter bar">
        <KitFilterBarSection />
      </KitSection>

      <KitSection filePath="src/shared-components/page-header.tsx" title="Page header">
        <KitPageHeaderSection />
      </KitSection>

      <KitSection filePath="src/shared-components/breadcrumb-trail.tsx" title="Breadcrumb trail">
        <KitBreadcrumbSection />
      </KitSection>

      <KitSection filePath="src/shared-components/terminal-log-box.tsx" title="Terminal log box">
        <KitTerminalLogSection />
      </KitSection>

      <KitSection filePath="src/shared-components/metric-tile-grid.tsx" title="Metric tile grid">
        <KitMetricTileGridSection />
      </KitSection>

      <KitSection filePath="src/shared-components/glassmorphic-card.tsx" title="Glassmorphic card">
        <KitGlassmorphicCardSection />
      </KitSection>

      <KitSection filePath="src/shared-components/user-avatar.tsx" title="Avatars">
        <KitAvatarsSection />
      </KitSection>

      <KitSection filePath="src/shared-components/workspace-mark.tsx" title="Workspace and brand marks">
        <KitMarksSection />
      </KitSection>
    </div>
  );
}
