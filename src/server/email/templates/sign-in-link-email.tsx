import { Button, Heading, Link, Text } from "@react-email/components";
import { EMAIL_THEME } from "@/lib/constants/email";
import type { SignInLinkEmailProps } from "@/lib/types/email";
import { EmailLayout } from "@/server/email/templates/email-layout";

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const styles = {
  heading: {
    fontSize: "20px",
    color: EMAIL_THEME.foreground,
    margin: "0 0 16px",
  },
  text: {
    fontSize: "14px",
    color: EMAIL_THEME.foreground,
    margin: "0 0 16px",
  },
  button: {
    backgroundColor: EMAIL_THEME.accent,
    color: EMAIL_THEME.accentForeground,
    fontSize: "14px",
    fontWeight: 600,
    padding: "12px 20px",
    borderRadius: "9999px",
    textDecoration: "none",
  },
  fallback: {
    fontSize: "12px",
    color: EMAIL_THEME.muted,
    margin: "16px 0",
    wordBreak: "break-all" as const,
  },
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

// Says nothing about assessments: a sign-in link signs into an account, and
// what the account is for is not this template's business.
/** The generic sign-in-link email every requested sign-in flow sends. */
export function SignInLinkEmail({ signInUrl, expiresInMinutes }: SignInLinkEmailProps) {
  return (
    <EmailLayout previewText="Sign in to recruit-me">
      <Heading style={styles.heading}>Sign in to recruit-me</Heading>
      <Text style={styles.text}>
        Click the button below to sign in. This link works once and expires in{" "}
        {expiresInMinutes} minutes.
      </Text>
      <Button href={signInUrl} style={styles.button}>
        Sign in
      </Button>
      <Text style={styles.fallback}>
        Or paste this link into your browser: <Link href={signInUrl}>{signInUrl}</Link>
      </Text>
      <Text style={styles.text}>If you didn&apos;t ask for this, ignore this email.</Text>
    </EmailLayout>
  );
}
