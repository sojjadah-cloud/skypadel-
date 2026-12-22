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

import { env } from '../config/env.js';

export const mailer = {
  configured: false,
  async send(msg: MailMessage) {
    // Message bodies can contain secrets (password-reset links). They are only printed in local
    // development; everywhere else the log records that a message was dropped, without the body.
    if (env.NODE_ENV === 'development') {
      console.info(`[mail:not-configured] to=${msg.to} subject="${msg.subject}"\n${msg.text}`);
    } else if (!env.isTest) {
      console.warn(`[mail:not-configured] message not sent (subject="${msg.subject}"). Connect an email provider — see docs/DEPLOYMENT.md.`);
    }
  },
};
