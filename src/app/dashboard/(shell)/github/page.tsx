import type { Metadata } from "next";
import { GithubPanel } from "@/app/dashboard/(shell)/github/components/github-panel";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type GithubPageProps = {
  searchParams: Promise<{ error?: string }>;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = { title: "GitHub · recruit-me" };

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** GitHub management tab; the dashboard layout gates access. */
export default async function GithubPage({ searchParams }: GithubPageProps) {
  const { error } = await searchParams;

  return <GithubPanel errorParam={error} />;
}
