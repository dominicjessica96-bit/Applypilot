import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";

type EmailProps = {
  name: string;
  url: string;
};

const main = {
  backgroundColor: "#fcfaf6",
  color: "#111a2c",
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  padding: "32px 12px",
};

const container = {
  backgroundColor: "#ffffff",
  border: "1px solid #e6eaf0",
  borderRadius: "10px",
  margin: "0 auto",
  maxWidth: "520px",
  padding: "32px",
};

const heading = {
  color: "#0b1220",
  fontSize: "22px",
  fontWeight: 600,
  lineHeight: "30px",
  margin: "0 0 12px",
};

const paragraph = {
  color: "#2a3a55",
  fontSize: "15px",
  lineHeight: "24px",
  margin: "0 0 16px",
};

const button = {
  backgroundColor: "#0f766e",
  borderRadius: "6px",
  color: "#ffffff",
  display: "inline-block",
  fontSize: "15px",
  fontWeight: 600,
  padding: "12px 20px",
  textDecoration: "none",
};

const footer = {
  color: "#5b6b85",
  fontSize: "12px",
  lineHeight: "20px",
  margin: "20px 0 0",
};

function Shell({
  preview,
  children,
}: {
  preview: string;
  children: React.ReactNode;
}) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={main}>
        <Container style={container}>
          <Text
            style={{
              color: "#0f766e",
              fontSize: "13px",
              fontWeight: 700,
              letterSpacing: "0.08em",
              margin: "0 0 20px",
              textTransform: "uppercase",
            }}
          >
            ApplyPilot
          </Text>
          {children}
          <Hr style={{ borderColor: "#e6eaf0", margin: "24px 0 16px" }} />
          <Text style={footer}>
            ApplyPilot prepares applications from facts you have verified. You
            review every line and submit on the employer&apos;s own site.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}

export function VerificationEmail({ name, url }: EmailProps) {
  return (
    <Shell preview="Verify your email to finish setting up ApplyPilot">
      <Heading style={heading}>Verify your email</Heading>
      <Text style={paragraph}>Hello {name || "there"},</Text>
      <Text style={paragraph}>
        Confirm this email address to finish setting up your private ApplyPilot
        workspace. The link expires in 15 minutes.
      </Text>
      <Section style={{ margin: "24px 0" }}>
        <Button href={url} style={button}>
          Verify email
        </Button>
      </Section>
      <Text style={{ ...paragraph, fontSize: "13px" }}>
        If the button does not work, copy this address into your browser:
        <br />
        <Link href={url} style={{ color: "#0f5f58", wordBreak: "break-all" }}>
          {url}
        </Link>
      </Text>
      <Text style={{ ...paragraph, fontSize: "13px", marginBottom: 0 }}>
        If you did not create an ApplyPilot account, you can ignore this email.
      </Text>
    </Shell>
  );
}

export function AccountDeletedEmail({ name }: { name: string }) {
  return (
    <Shell preview="Your ApplyPilot workspace has been deleted">
      <Heading style={heading}>Your workspace was deleted</Heading>
      <Text style={paragraph}>Hello {name || "there"},</Text>
      <Text style={paragraph}>
        Your ApplyPilot account and the data linked to it — profile, CV files,
        verified facts, preferences, and application drafts — have been
        permanently removed. Any active sessions were ended.
      </Text>
      <Text style={paragraph}>
        Security audit events are kept without your personal details for up to
        12 months, as described in the privacy notice. You can create a new
        account at any time.
      </Text>
      <Text style={{ ...paragraph, fontSize: "13px", marginBottom: 0 }}>
        If you did not request this deletion, contact privacy@applypilot.app
        immediately.
      </Text>
    </Shell>
  );
}

export function PasswordResetEmail({ name, url }: EmailProps) {
  return (
    <Shell preview="Reset your ApplyPilot password">
      <Heading style={heading}>Reset your password</Heading>
      <Text style={paragraph}>Hello {name || "there"},</Text>
      <Text style={paragraph}>
        Use the link below to choose a new password. It expires in 30 minutes.
        Signing in elsewhere will be revoked once the password changes.
      </Text>
      <Section style={{ margin: "24px 0" }}>
        <Button href={url} style={button}>
          Choose a new password
        </Button>
      </Section>
      <Text style={{ ...paragraph, fontSize: "13px" }}>
        If the button does not work, copy this address into your browser:
        <br />
        <Link href={url} style={{ color: "#0f5f58", wordBreak: "break-all" }}>
          {url}
        </Link>
      </Text>
      <Text style={{ ...paragraph, fontSize: "13px", marginBottom: 0 }}>
        If you did not ask for a reset, no action is needed. Your password has
        not changed.
      </Text>
    </Shell>
  );
}
