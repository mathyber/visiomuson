import { config } from '../config.js';

const isDev = process.env.NODE_ENV !== 'production';

export async function sendVerificationEmail(to: string, token: string): Promise<void> {
  const link = `${config.frontendUrl}/?verifyToken=${token}`;

  if (isDev) {
    console.log(`\n[DEV] Verification email → ${to}`);
    console.log(`  Open this link: ${link}\n`);
    return;
  }

  throw new Error('Email sending is not configured for production. Set up SMTP in config.');
}

export async function sendPasswordResetEmail(to: string, token: string): Promise<void> {
  const link = `${config.frontendUrl}/?resetToken=${token}`;

  if (isDev) {
    console.log(`\n[DEV] Password reset email → ${to}`);
    console.log(`  Open this link: ${link}\n`);
    return;
  }

  throw new Error('Email sending is not configured for production. Set up SMTP in config.');
}
