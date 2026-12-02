export interface PlainTextEmailContent {
  subject: string;
  text: string;
}

export function buildPasswordResetEmailContent(
  resetLink: string,
): PlainTextEmailContent {
  return {
    subject: "Reset your NovelVerse password",
    text:
      `Use the link below within 15 minutes to reset your password:\n` +
      `${resetLink}\n\n` +
      `If you did not request this change, you can ignore this email.`,
  };
}

export function buildOAuthInitialPasswordEmailContent(
  to: string,
  input: { username: string; password: string; appUrl: string },
): PlainTextEmailContent {
  return {
    subject: "Welcome to NovelVerse - Your Temporary Password",
    text:
      `Welcome to NovelVerse!\n\n` +
      `Your account was created through Google sign-in. Here are your sign-in credentials in case you want to log in directly with email and password:\n\n` +
      `Username: ${input.username}\n` +
      `Email: ${to}\n` +
      `Temporary Password: ${input.password}\n\n` +
      `For your account security, please sign in and change this password immediately in your account settings (${input.appUrl}/profile).\n\n` +
      `If you did not create this account, please change your password right away or contact support.`,
  };
}
