import type { Metadata } from "next";
import { CopilotPanel } from "@/app/org/[orgSlug]/copilot/components/copilot-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type CopilotThreadPageProps = {
  params: Promise<{ orgSlug: string; threadId: string }>;
  searchParams: Promise<{ focus?: string | string[] }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Copilot · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** One saved copilot thread, replayed from the database and live on its socket. */
export default async function CopilotThreadPage({
  params,
  searchParams,
}: CopilotThreadPageProps) {
  const [{ orgSlug, threadId }, { focus }] = await Promise.all([
    params,
    searchParams,
  ]);

  return (
    <CopilotPanel orgSlug={orgSlug} threadId={threadId} focusParam={focus} />
  );
}
