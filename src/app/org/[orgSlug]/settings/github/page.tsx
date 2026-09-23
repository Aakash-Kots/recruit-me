import type { Metadata } from "next";
import { GithubSettingsPanel } from "@/app/org/[orgSlug]/settings/components/github-settings-panel";
import { GITHUB_CONNECT_PARAM } from "@/lib/constants/github-app";
import { toGithubConnectOutcome } from "@/lib/helpers/github-app/to-connect-outcome";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GithubSettingsPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "GitHub · Settings · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** The workspace's GitHub connection, for owners and admins only. */
export default async function GithubSettingsPage({
  params,
  searchParams,
}: GithubSettingsPageProps) {
  const { orgSlug } = await params;
  const outcome = (await searchParams)[GITHUB_CONNECT_PARAM];

  return (
    <GithubSettingsPanel
      orgSlug={orgSlug}
      connectOutcome={toGithubConnectOutcome(
        typeof outcome === "string" ? outcome : null,
      )}
    />
  );
}
