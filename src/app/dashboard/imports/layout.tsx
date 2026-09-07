import type { ReactNode } from "react";
import { requirePlatformAdmin } from "@/server/platform";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type ImportsLayoutProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** Gate only: 404s a non-admin. Nests inside the dashboard shell for its sidebar. */
export default async function ImportsLayout({ children }: ImportsLayoutProps) {
  await requirePlatformAdmin();

  return children;
}
