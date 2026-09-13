import { Body, Container, Head, Hr, Html, Preview, Text } from "@react-email/components";
import { EMAIL_THEME } from "@/lib/constants/email";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type EmailLayoutProps = {
  previewText: string;
  children: React.ReactNode;
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const styles = {
  body: {
    backgroundColor: EMAIL_THEME.background,
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  },
  container: {
    maxWidth: "480px",
    margin: "0 auto",
    padding: "32px 24px",
  },
  wordmark: {
    fontSize: "16px",
    fontWeight: 700,
    color: EMAIL_THEME.foreground,
    margin: "0 0 24px",
  },
  hr: {
    borderColor: EMAIL_THEME.border,
    margin: "32px 0 16px",
  },
  footer: {
    fontSize: "12px",
    color: EMAIL_THEME.muted,
    margin: 0,
  },
};

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The shared shell every email renders inside: wordmark header, body, footer. */
export function EmailLayout({ previewText, children }: EmailLayoutProps) {
  return (
    <Html>
      <Head />
      <Preview>{previewText}</Preview>
      <Body style={styles.body}>
        <Container style={styles.container}>
          <Text style={styles.wordmark}>recruit-me</Text>
          {children}
          <Hr style={styles.hr} />
          <Text style={styles.footer}>
            You received this because an account on recruit-me uses this address.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
