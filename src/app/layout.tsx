import type { Metadata } from "next";
import "./globals.css";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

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
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
