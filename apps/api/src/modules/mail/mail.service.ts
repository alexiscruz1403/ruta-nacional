import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isSimulated } from '../../common/simulation';
import { type Env } from '../../config/env';

export interface MailAttachment {
  filename: string;
  content: Buffer;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: MailAttachment[];
}

/** Accounts of the demo: nobody reads those mailboxes, and demo.com belongs to someone else. */
const FICTITIOUS = /(@demo\.com|\.example)$/i;

/**
 * Transactional email. With RESEND_API_KEY it sends through Resend; without it the message
 * is written to the log (development). In tests the messages are kept in `outbox`.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly apiKey: string | undefined;
  private readonly from: string;
  private readonly isTest: boolean;
  /** Sent messages, only filled in tests. */
  readonly outbox: MailMessage[] = [];

  constructor(config: ConfigService<Env, true>) {
    this.apiKey = config.get('RESEND_API_KEY', { infer: true });
    this.from = config.get('MAIL_FROM', { infer: true });
    this.isTest = config.get('NODE_ENV', { infer: true }) === 'test';
  }

  async send(message: MailMessage): Promise<void> {
    if (isSimulated()) return;
    if (this.isTest) {
      this.outbox.push(message);
      return;
    }
    if (!this.apiKey) {
      const files = message.attachments?.map((a) => a.filename).join(', ');
      this.logger.log(
        `Mail to ${message.to}: ${message.subject}\n${message.text}${files ? `\nAttachments: ${files}` : ''}`,
      );
      return;
    }
    if (FICTITIOUS.test(message.to)) return;
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: this.from,
        ...message,
        attachments: message.attachments?.map((a) => ({
          filename: a.filename,
          content: a.content.toString('base64'),
        })),
      }),
    });
    if (!res.ok) {
      // A failed email must not break the request that triggered it.
      this.logger.error(`Resend answered ${res.status} for "${message.subject}"`);
    }
  }
}
