import type { NextConfig } from "next";
// Relative paths: the `@/` alias is not resolved when Next loads this file.
import {
  OrgAssessmentsTab,
  OrgCandidatesTab,
  OrgSection,
  OrgSettingsTab,
} from "./src/lib/enums/organizations";
import { AppRoute } from "./src/lib/enums/routes";

const WORKSPACE_ROUTE = `${AppRoute.OrgRoot}/:orgSlug`;
const WORKSPACE_BRIEFS_ROUTE = `${WORKSPACE_ROUTE}/${OrgSection.Assessments}/${OrgAssessmentsTab.Briefs}`;

const nextConfig: NextConfig = {
  // CI gates typecheck separately; keep the build focused on bundling.
  typescript: {
    ignoreBuildErrors: true,
  },
  experimental: {
    serverActions: {
      // Resume uploads flow through server actions.
      bodySizeLimit: "10mb",
    },
  },
  // Workspace pages that moved under a tabbed section. Their old paths no
  // longer exist as sections, so the sources are literal; bookmarks keep working.
  async redirects() {
    return [
      {
        source: `${WORKSPACE_ROUTE}/members`,
        destination: `${WORKSPACE_ROUTE}/${OrgSection.Settings}/${OrgSettingsTab.Members}`,
        permanent: false,
      },
      {
        source: `${WORKSPACE_ROUTE}/briefs`,
        destination: WORKSPACE_BRIEFS_ROUTE,
        permanent: false,
      },
      {
        source: `${WORKSPACE_ROUTE}/briefs/:briefId`,
        destination: `${WORKSPACE_BRIEFS_ROUTE}/:briefId`,
        permanent: false,
      },
      {
        source: `${WORKSPACE_ROUTE}/search`,
        destination: `${WORKSPACE_ROUTE}/${OrgSection.Candidates}/${OrgCandidatesTab.Search}`,
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
