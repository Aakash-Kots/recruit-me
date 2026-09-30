import type { NextConfig } from "next";
// Relative paths: the `@/` alias is not resolved when Next loads this file.
import { OrgSection, OrgSettingsTab } from "./src/lib/enums/organizations";
import { AppRoute } from "./src/lib/enums/routes";

const WORKSPACE_ROUTE = `${AppRoute.OrgRoot}/:orgSlug`;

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
    // Reuse a visited page's payload for 30s so switching back is instant;
    // actions still refresh it through revalidation.
    staleTimes: {
      dynamic: 30,
    },
  },
  // Workspace pages that moved to a new address. Their old paths no longer
  // exist, so the sources are literal; bookmarks keep working.
  async redirects() {
    return [
      {
        source: `${WORKSPACE_ROUTE}/members`,
        destination: `${WORKSPACE_ROUTE}/${OrgSection.Settings}/${OrgSettingsTab.Members}`,
        permanent: false,
      },
      // Briefs now live on their role as role assessments, so any old brief
      // address lands on the roles list.
      {
        source: `${WORKSPACE_ROUTE}/briefs/:path*`,
        destination: `${WORKSPACE_ROUTE}/${OrgSection.Roles}`,
        permanent: false,
      },
      {
        source: `${WORKSPACE_ROUTE}/${OrgSection.Assessments}/briefs/:path*`,
        destination: `${WORKSPACE_ROUTE}/${OrgSection.Roles}`,
        permanent: false,
      },
      {
        source: `${WORKSPACE_ROUTE}/${OrgSection.Candidates}/search`,
        destination: `${WORKSPACE_ROUTE}/${OrgSection.Search}`,
        permanent: false,
      },
      // The candidate overview is gone; the bare dashboard, which every
      // "your profile" link still names, opens on assessments.
      {
        source: AppRoute.Dashboard,
        destination: AppRoute.Assessments,
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
