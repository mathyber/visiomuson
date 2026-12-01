export const SITE_VERSION = 'v0.38.0 beta';

// Operator/contact details shown on the legal pages (Privacy, Terms, Cookies, Copyright, Data rights,
// Security) and in the AI-credits hint. Set them via env vars when deploying your own instance;
// the defaults are neutral placeholders.
const env = import.meta.env;
export const LEGAL_OPERATOR_NAME: string = env.VITE_LEGAL_OPERATOR_NAME || '[operator name]';
export const LEGAL_CONTACT_EMAIL: string = env.VITE_LEGAL_CONTACT_EMAIL || 'contact@example.com';
export const LEGAL_SECURITY_EMAIL: string = env.VITE_LEGAL_SECURITY_EMAIL || LEGAL_CONTACT_EMAIL;
// Product contact (AI-credits top-up requests), kept separate from the legal contact on purpose.
export const CREDITS_CONTACT_EMAIL: string = env.VITE_CREDITS_CONTACT_EMAIL || LEGAL_CONTACT_EMAIL;
