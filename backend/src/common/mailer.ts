/**
 * Outgoing email. No provider is connected yet: messages are written to the server log so the
 * flows (password reset, confirmations) can be exercised in development. To go live, implement
 * `send` with your provider (SES, SendGrid, Postmark, SMTP…) — see docs/DEPLOYMENT.md.
 */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export const mailer = {
  configured: false,
  async send(msg: MailMessage) {
    console.info(`[mail:not-configured] to=${msg.to} subject="${msg.subject}"\n${msg.text}`);
  },
};
