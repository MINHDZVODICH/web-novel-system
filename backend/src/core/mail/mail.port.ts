export interface MailSenderPort {
  sendPasswordResetEmail(to: string, resetLink: string): Promise<void>;
  sendOAuthInitialPasswordEmail?(
    to: string,
    input: { username: string; password: string; appUrl: string },
  ): Promise<void>;
}
