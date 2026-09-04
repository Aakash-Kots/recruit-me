import type { Metadata } from "next";
import { JoinLinkPanel } from "@/app/org/join/[token]/components/join-link-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type JoinPageProps = {
  params: Promise<{ token: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Join workspace · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Where an open join link lands. */
export default async function JoinPage({ params }: JoinPageProps) {
  const { token } = await params;

  return <JoinLinkPanel token={token} />;
}
