export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export async function sendEmail(apiKey: string, from: string, input: SendEmailInput): Promise<void> {
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [input.to],
      subject: input.subject,
      text: input.text,
      html: input.html,
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Resend rejected the message (${response.status}). ${detail}`.trim());
  }
}

export function verificationMessage(origin: string, token: string) {
  const link = `${origin}/verify-email?token=${encodeURIComponent(token)}`;
  return {
    subject: "Verify your Renote email",
    text: `Confirm your email for Renote:\n${link}\n\nThis link expires in 24 hours. If you did not create an account, you can ignore this message.`,
    html: `<p>Confirm your email for Renote.</p><p><a href="${escapeHtml(link)}">Verify email</a></p><p>This link expires in 24 hours. If you did not create an account, you can ignore this message.</p>`,
  };
}

export function signInMessage(origin: string) {
  const link = `${origin}/app`;
  return {
    subject: "You signed in to Renote",
    text: `A sign-in to Renote just succeeded.\n\nOpen Renote: ${link}\n\nIf this was not you, reset your password.`,
    html: `<p>A sign-in to Renote just succeeded.</p><p><a href="${escapeHtml(link)}">Open Renote</a></p><p>If this was not you, reset your password.</p>`,
  };
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
