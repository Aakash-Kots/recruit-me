import type { ReactNode } from "react";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type AuthLayoutProps = {
  children: ReactNode;
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// No header, no logo, no theme toggle: the terminal is the whole page, and
// chrome around it would frame it as one widget among several.
/** Guest-only shell for /login and /signup; the pages bounce a signed-in reader to their destination. */
export default function AuthLayout({ children }: AuthLayoutProps) {
  return (
    // Top-aligned rather than centred: the terminal grows a field at a time,
    // and centring would slide the whole flow up on every answer.
    <main className="flex min-h-screen justify-center px-6 py-24">
      <div className="w-full max-w-xl">{children}</div>
    </main>
  );
}
