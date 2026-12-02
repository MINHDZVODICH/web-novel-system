import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common";
import * as nodemailer from "nodemailer";
import { APP_CONFIG, type AppConfig } from "../../config/env";
import type { MailSenderPort } from "./mail.port";
import {
  buildOAuthInitialPasswordEmailContent,
  buildPasswordResetEmailContent,
  type PlainTextEmailContent,
} from "./mail-templates";

export interface SmtpTransporterLike {
  sendMail(options: {
    from: string;
    to: string;
    subject: string;
    text: string;
  }): Promise<unknown>;
  close?(): void;
}

@Injectable()
export class SmtpMailAdapter implements MailSenderPort, OnModuleDestroy {
  private readonly transporter: SmtpTransporterLike | null;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    transporter?: SmtpTransporterLike,
  ) {
    if (transporter) {
      this.transporter = transporter;
    } else if (config.smtp) {
      this.transporter = nodemailer.createTransport({
        host: config.smtp.host,
        port: config.smtp.port,
        secure: config.smtp.secure,
        auth: {
          user: config.smtp.user,
          pass: config.smtp.pass,
        },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
    } else {
      this.transporter = null;
    }
  }

  onModuleDestroy(): void {
    this.transporter?.close?.();
  }

  private async sendPlainTextEmail(
    to: string,
    content: PlainTextEmailContent,
  ): Promise<void> {
    if (!this.transporter || !this.config.smtp) {
      throw new Error(
        "SMTP email transport is not configured (SMTP_HOST, SMTP_USER, and SMTP_PASS required).",
      );
    }

    // Never log resetLink, tokens, or temporary passwords.
    await this.transporter.sendMail({
      from: this.config.smtp.fromEmail,
      to,
      subject: content.subject,
      text: content.text,
    });
  }

  async sendPasswordResetEmail(to: string, resetLink: string): Promise<void> {
    await this.sendPlainTextEmail(
      to,
      buildPasswordResetEmailContent(resetLink),
    );
  }

  async sendOAuthInitialPasswordEmail(
    to: string,
    input: { username: string; password: string; appUrl: string },
  ): Promise<void> {
    await this.sendPlainTextEmail(
      to,
      buildOAuthInitialPasswordEmailContent(to, input),
    );
  }
}
