import type { Metadata } from "next";
import { InvitationPanel } from "@/app/org/invitations/[invitationId]/components/invitation-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type InvitationPageProps = {
  params: Promise<{ invitationId: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Invitation · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Where an email-bound invitation lands. */
export default async function InvitationPage({ params }: InvitationPageProps) {
  const { invitationId } = await params;

  return <InvitationPanel invitationId={invitationId} />;
}
