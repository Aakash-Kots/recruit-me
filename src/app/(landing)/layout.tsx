import { LandingFooter } from "@/app/(landing)/components/landing-footer";
import { LandingNav } from "@/app/(landing)/components/landing-nav";

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

export default function MarketingLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex min-h-screen flex-col">
      <LandingNav />
      <main className="flex-1">{children}</main>
      <LandingFooter />
    </div>
  );
}
