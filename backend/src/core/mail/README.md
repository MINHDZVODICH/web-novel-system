# Mail Delivery (`src/core/mail`)

Transactional email abstraction supporting both AWS SES and SMTP transports plus plain-text message templates. Also contains `.gitkeep`.

## Files

| File | Key Exports | Responsibility |
| --- | --- | --- |
| `mail.port.ts` | `MailSenderPort` | Port interface defining `sendPasswordResetEmail(to, resetLink)` and optional `sendOAuthInitialPasswordEmail(to, input)`. |
| `mail.tokens.ts` | `MAIL_SENDER_PORT` | NestJS DI injection token bound in [`ConfigModule`](../../config/config.module.ts) to `SmtpMailAdapter` (when `AppConfig.smtp` is configured) or `SesMailAdapter`. |
| `mail-templates.ts` | `PlainTextEmailContent`, `buildPasswordResetEmailContent`, `buildOAuthInitialPasswordEmailContent` | Builds plain-text subject/body payloads for 15-minute password reset links and Google OAuth initial temporary passwords. |
| `ses-mail.adapter.ts` | `SesMailAdapter` | Sends UTF-8 plain-text emails via `@aws-sdk/client-ses` (`SendEmailCommand`) using `AWS_REGION` and `SES_FROM_EMAIL`. |
| `smtp-mail.adapter.ts` | `SmtpMailAdapter`, `SmtpTransporterLike` | Sends plain-text emails via `nodemailer` using `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM_EMAIL`, closing the transporter on module destroy. |
