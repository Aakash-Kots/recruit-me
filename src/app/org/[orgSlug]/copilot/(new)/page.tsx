import type { Metadata } from "next";
import { CopilotPanel } from "@/app/org/[orgSlug]/copilot/components/copilot-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotPageProps = {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ focus?: string | string[] }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Copilot · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** A new copilot chat, optionally opened with records pinned by `?focus=`. */
export default async function CopilotPage({
  params,
  searchParams,
}: CopilotPageProps) {
  const [{ orgSlug }, { focus }] = await Promise.all([params, searchParams]);

  return <CopilotPanel orgSlug={orgSlug} threadId={null} focusParam={focus} />;
}
