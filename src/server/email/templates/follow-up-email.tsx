import { Button, Heading, Link, Text } from "@react-email/components";
import { EMAIL_THEME } from "@/lib/constants/email";
import type { FollowUpEmailProps } from "@/lib/types/email";
import { EmailLayout } from "@/server/email/templates/email-layout";

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

type FollowUpEmailBodyProps = FollowUpEmailProps & {
  previewText: string;
  heading: string;
};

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
/* Sub-components */
// /////////////////////////////////////////////

function FollowUpEmailBody({
  previewText,
  heading,
  workspaceName,
  briefTitle,
  questionCount,
  totalSuggestedMinutes,
  dueAtLabel,
  followUpUrl,
}: FollowUpEmailBodyProps) {
  return (
    <EmailLayout previewText={previewText}>
      <Heading style={styles.heading}>{heading}</Heading>
      <Text style={styles.text}>
        {workspaceName} would like a short recorded follow-up on your submission
        for {briefTitle}: {questionCount}{" "}
        {questionCount === 1 ? "question" : "questions"}, about{" "}
        {totalSuggestedMinutes} minutes, answered in one take.
      </Text>
      <Text style={styles.text}>Begin it before {dueAtLabel}.</Text>
      <Button href={followUpUrl} style={styles.button}>
        Open follow-up
      </Button>
      <Text style={styles.fallback}>
        Or paste this link into your browser:{" "}
        <Link href={followUpUrl}>{followUpUrl}</Link>
      </Text>
    </EmailLayout>
  );
}

// /////////////////////////////////////////////
/* Component */
// /////////////////////////////////////////////

/** The email a candidate gets when their submission opens a recorded follow-up. */
export function FollowUpOpenedEmail(props: FollowUpEmailProps) {
  return (
    <FollowUpEmailBody
      {...props}
      previewText={`Your follow-up for ${props.workspaceName} is open`}
      heading="Your recorded follow-up is open"
    />
  );
}

/** The email a candidate gets halfway through a follow-up window they have not begun. */
export function FollowUpReminderEmail(props: FollowUpEmailProps) {
  return (
    <FollowUpEmailBody
      {...props}
      previewText={`Your follow-up for ${props.workspaceName} is still open`}
      heading="Your recorded follow-up is still open"
    />
  );
}
