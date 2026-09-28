import type { Metadata } from "next";
import { WelcomePanel } from "@/app/welcome/components/welcome-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type WelcomePageProps = {
  searchParams: Promise<{ callbackURL?: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "Welcome · recruit-me" };

// /////////////////////////////////////////////
/* Page */
// /////////////////////////////////////////////

/** Asks a new account what it's here for, and routes an account that has answered. */
export default async function WelcomePage({ searchParams }: WelcomePageProps) {
  const { callbackURL } = await searchParams;
  return <WelcomePanel rawCallbackPath={callbackURL} />;
}
