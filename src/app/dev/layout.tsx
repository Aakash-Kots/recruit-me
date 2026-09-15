import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type DevLayoutProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

export const metadata: Metadata = {
  title: "Dev",
  robots: { index: false },
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Next inlines NODE_ENV at build time, so a production build (and any preview
// deployment) serves the root 404 with no dev-only route ever reachable.
/** Gates every `/dev` route behind non-production. */
export default function DevLayout({ children }: DevLayoutProps) {
  if (process.env.NODE_ENV === "production") notFound();

  return children;
}
