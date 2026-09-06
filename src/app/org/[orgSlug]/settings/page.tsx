import type { Metadata } from "next";
import { SettingsPanel } from "@/app/org/[orgSlug]/components/settings-panel";
import { GITHUB_CONNECT_PARAM } from "@/lib/constants/github-app";
import { toGithubConnectOutcome } from "@/lib/helpers/github-app/to-connect-outcome";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type SettingsPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Settings · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Workspace settings, for owners and admins only. */
export default async function SettingsPage({
  params,
  searchParams,
}: SettingsPageProps) {
  const { orgSlug } = await params;
  const outcome = (await searchParams)[GITHUB_CONNECT_PARAM];

  return (
    <SettingsPanel
      orgSlug={orgSlug}
      connectOutcome={toGithubConnectOutcome(
        typeof outcome === "string" ? outcome : null,
      )}
    />
  );
}
