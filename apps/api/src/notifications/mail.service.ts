import { Injectable, Logger } from '@nestjs/common';
import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  ics?: { filename: string; content: string };
}

export type MailResult = { status: 'SENT' } | { status: 'SKIPPED'; detail: string } | { status: 'FAILED'; detail: string };

/**
 * Optional SMTP delivery. When SMTP_URL is not set, nothing is sent and callers record SKIPPED.
 * Message bodies are never logged in production (they may contain reset links).
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger('Mail');
  private transporter: Transporter | null = null;

  get enabled() {
    return Boolean(config().SMTP_URL);
  }

  async send(msg: MailMessage): Promise<MailResult> {
    const c = config();
    if (!c.SMTP_URL) {
      if (c.NODE_ENV === 'development') this.logger.log(`[dev mail, SMTP not configured] to=${msg.to} subject="${msg.subject}"\n${msg.text}`);
      return { status: 'SKIPPED', detail: 'E-mail is not configured on this server' };
    }
    try {
      this.transporter ??= nodemailer.createTransport(c.SMTP_URL);
      await this.transporter.sendMail({
        from: c.MAIL_FROM,
        to: msg.to,
        subject: msg.subject,
        text: msg.text,
        ...(msg.ics ? { icalEvent: { filename: msg.ics.filename, method: 'REQUEST', content: msg.ics.content } } : {}),
      });
      return { status: 'SENT' };
    } catch (e) {
      const detail = e instanceof Error ? e.message.slice(0, 300) : 'Unknown SMTP error';
      this.logger.warn(`SMTP send failed: ${detail}`);
      return { status: 'FAILED', detail };
    }
  }
}
