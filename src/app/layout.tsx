import type { Metadata } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import { Toaster } from "@/shadcn-components/sonner";
import { TooltipProvider } from "@/shadcn-components/tooltip";
import { ThemeProvider } from "@/shared-components/theme-provider";
import "./globals.css";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "recruit-me",
  description: "A recruiter-focused tool for evaluating software candidates.",
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    // next-themes writes the theme class onto <html> before React hydrates.
    <html lang="en" suppressHydrationWarning>
      <body
        className={`${inter.variable} ${geistMono.variable} antialiased`}
      >
        <ThemeProvider>
          <TooltipProvider>
            {children}
            <Toaster />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
