import { config } from '../config.js';

const isDev = process.env.NODE_ENV !== 'production';
const APP_NAME = 'Visiomuson';

interface MailAttachment {
  filename: string;
  content: Buffer;
  contentType?: string;
}

interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  replyTo?: string;
  attachments?: MailAttachment[];
}

interface MailTransport {
  sendMail(options: {
    from: string;
    to: string;
    subject: string;
    text: string;
    html: string;
    replyTo?: string;
    attachments?: MailAttachment[];
  }): Promise<unknown>;
}

let transporterPromise: Promise<MailTransport> | null = null;

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function isSmtpConfigured(): boolean {
  return Boolean(config.smtpHost && config.smtpPort && config.smtpFrom);
}

function missingSmtpConfigError(): Error {
  return new Error(
    'Email sending is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_FROM, and optional SMTP_USER/SMTP_PASS.'
  );
}

async function getTransporter(): Promise<MailTransport> {
  if (!isSmtpConfigured()) {
    throw missingSmtpConfigError();
  }

  transporterPromise ??= (async () => {
    if (config.smtpUser && !config.smtpPass) {
      throw new Error('SMTP_USER is set but SMTP_PASS is missing.');
    }

    const nodemailerModule = (await import('nodemailer')) as typeof import('nodemailer') & {
      default?: {
        createTransport: typeof import('nodemailer').createTransport;
      };
    };
    const createTransport = nodemailerModule.createTransport ?? nodemailerModule.default?.createTransport;
    if (!createTransport) {
      throw new Error('Failed to load nodemailer transport factory.');
    }

    return createTransport({
      host: config.smtpHost!,
      port: config.smtpPort!,
      secure: config.smtpSecure,
      auth: config.smtpUser
        ? {
            user: config.smtpUser,
            pass: config.smtpPass ?? '',
          }
        : undefined,
      requireTLS: config.smtpRequireTls,
      connectionTimeout: config.smtpConnectionTimeoutMs,
      greetingTimeout: config.smtpGreetingTimeoutMs,
      socketTimeout: config.smtpSocketTimeoutMs,
      tls: {
        rejectUnauthorized: config.smtpTlsRejectUnauthorized,
      },
    });
  })();

  return transporterPromise;
}

async function sendMail(message: MailMessage): Promise<void> {
  if (!isSmtpConfigured()) {
    if (isDev) {
      console.log(`\n[DEV] ${message.subject} -> ${message.to}`);
      console.log(message.text);
      if (message.attachments?.length) {
        console.log(`[DEV] attachments: ${message.attachments.map((a) => a.filename).join(', ')}`);
      }
      console.log('');
      return;
    }
    throw missingSmtpConfigError();
  }

  const transporter = await getTransporter();
  await transporter.sendMail({
    from: config.smtpFrom!,
    to: message.to,
    subject: message.subject,
    text: message.text,
    html: message.html,
    replyTo: message.replyTo ?? config.smtpReplyTo,
    attachments: message.attachments,
  });
}

export async function sendVerificationEmail(to: string, token: string): Promise<void> {
  const link = `${config.frontendUrl}/?verifyToken=${token}`;
  const escapedLink = escapeHtml(link);

  await sendMail({
    to,
    subject: `Confirm your email for ${APP_NAME}`,
    text: `Confirm your email for ${APP_NAME}\n\nOpen this link:\n${link}\n\nIf you did not create an account, you can ignore this email.`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
        <h2 style="margin-bottom: 12px;">Confirm your email</h2>
        <p>Open the link below to confirm your email for ${APP_NAME}.</p>
        <p><a href="${escapedLink}">${escapedLink}</a></p>
        <p>If you did not create an account, you can ignore this email.</p>
      </div>
    `,
  });
}

export async function sendEmailChangeVerificationEmail(to: string, token: string): Promise<void> {
  const link = `${config.frontendUrl}/?verifyToken=${token}`;
  const escapedLink = escapeHtml(link);

  await sendMail({
    to,
    subject: `Confirm your new ${APP_NAME} email`,
    text: `Confirm your new ${APP_NAME} email\n\nOpen this link:\n${link}\n\nYour current email stays active until you confirm this new address. If you did not request this change, you can ignore this email.`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
        <h2 style="margin-bottom: 12px;">Confirm your new email</h2>
        <p>Open the link below to confirm your new email for ${APP_NAME}.</p>
        <p><a href="${escapedLink}">${escapedLink}</a></p>
        <p>Your current email stays active until you confirm this new address.</p>
        <p>If you did not request this change, you can ignore this email.</p>
      </div>
    `,
  });
}

export async function sendPasswordResetEmail(to: string, token: string): Promise<void> {
  const link = `${config.frontendUrl}/?resetToken=${token}`;
  const escapedLink = escapeHtml(link);

  await sendMail({
    to,
    subject: `Reset your ${APP_NAME} password`,
    text: `Reset your ${APP_NAME} password\n\nOpen this link:\n${link}\n\nIf you did not request a password reset, you can ignore this email.`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
        <h2 style="margin-bottom: 12px;">Reset your password</h2>
        <p>Open the link below to set a new password for ${APP_NAME}.</p>
        <p><a href="${escapedLink}">${escapedLink}</a></p>
        <p>If you did not request a password reset, you can ignore this email.</p>
      </div>
    `,
  });
}

export async function sendAdminBackupConfirmationEmail(to: string, code: string): Promise<void> {
  await sendMail({
    to,
    subject: `${APP_NAME}: confirm admin backup`,
    text: `Admin backup confirmation code: ${code}\n\nThis code expires in 10 minutes.\nIf you did not request a backup, ignore this email.`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
        <h2 style="margin-bottom: 12px;">Admin backup confirmation</h2>
        <p>Use this one-time code to confirm backup creation:</p>
        <p style="font-size: 24px; font-weight: 700; letter-spacing: 0.08em;">${escapeHtml(code)}</p>
        <p>This code expires in 10 minutes.</p>
        <p>If you did not request a backup, ignore this email.</p>
      </div>
    `,
  });
}

export async function sendFeedbackEmail(
  to: string,
  payload: { message: string; fromEmail?: string; attachment?: MailAttachment },
): Promise<void> {
  const escapedMessage = escapeHtml(payload.message).replaceAll('\n', '<br/>');
  const fromLine = payload.fromEmail ? `From: ${payload.fromEmail}\n\n` : '';

  await sendMail({
    to,
    subject: `${APP_NAME}: new feedback`,
    text: `${fromLine}${payload.message}`,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
        <h2 style="margin-bottom: 12px;">New feedback</h2>
        ${payload.fromEmail ? `<p><strong>From:</strong> ${escapeHtml(payload.fromEmail)}</p>` : ''}
        <p>${escapedMessage}</p>
      </div>
    `,
    replyTo: payload.fromEmail,
    attachments: payload.attachment ? [payload.attachment] : undefined,
  });
}

export async function sendOperationalAlertEmail(to: string, subject: string, text: string): Promise<void> {
  const escapedText = escapeHtml(text).replaceAll('\n', '<br/>');
  await sendMail({
    to,
    subject: `${APP_NAME}: ${subject}`,
    text,
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
        <h2 style="margin-bottom: 12px;">${escapeHtml(subject)}</h2>
        <p>${escapedText}</p>
      </div>
    `,
  });
}
