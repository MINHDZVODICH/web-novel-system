import { Inject, Injectable } from "@nestjs/common";
import { SESClient, SendEmailCommand } from "@aws-sdk/client-ses";
import { APP_CONFIG, type AppConfig } from "../../config/env";
import type { MailSenderPort } from "./mail.port";
import {
  buildOAuthInitialPasswordEmailContent,
  buildPasswordResetEmailContent,
  type PlainTextEmailContent,
} from "./mail-templates";

@Injectable()
export class SesMailAdapter implements MailSenderPort {
  private readonly client: SESClient | null;
  private readonly hasInjectedClient: boolean;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    client?: SESClient,
  ) {
    this.hasInjectedClient = Boolean(client);
    this.client =
      client ||
      (config.awsRegion
        ? new SESClient({ region: config.awsRegion, maxAttempts: 1 })
        : null);
  }

  private async sendPlainTextEmail(
    to: string,
    content: PlainTextEmailContent,
  ): Promise<void> {
    if (!this.config.sesFromEmail || !this.client) {
      throw new Error(
        "SES email transport is not configured (SES_FROM_EMAIL and AWS_REGION required).",
      );
    }

    // Never log resetLink, tokens, or temporary passwords.
    await this.client.send(
      new SendEmailCommand({
        Source: this.config.sesFromEmail,
        Destination: { ToAddresses: [to] },
        Message: {
          Subject: {
            Data: content.subject,
            Charset: "UTF-8",
          },
          Body: {
            Text: {
              Data: content.text,
              Charset: "UTF-8",
            },
          },
        },
      }),
    );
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
