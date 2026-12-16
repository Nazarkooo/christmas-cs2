// Optional e-mail delivery. Configure SMTP_URL (e.g. smtps://user:pass@smtp.example.com:465) and MAIL_FROM.
// Without it, activation links are shown once to the approving admin to deliver through a secure channel.
import nodemailer from 'nodemailer';
import { syncLog } from './audit';

export const mailConfigured = () => !!process.env.SMTP_URL;

export async function sendMail(to: string, subject: string, text: string) {
  if (!mailConfigured()) return false;
  try {
    const t = nodemailer.createTransport(process.env.SMTP_URL);
    await t.sendMail({ from: process.env.MAIL_FROM || 'Appexoft CS2 League <no-reply@appexoft.com>', to, subject, text });
    await syncLog(undefined, { provider: 'EMAIL', action: 'send', status: 'SUCCESS', message: `${subject} → ${to}` });
    return true;
  } catch (e) {
    await syncLog(undefined, { provider: 'EMAIL', action: 'send', status: 'ERROR', message: `${subject} → ${to}: ${(e as Error).message}` });
    return false;
  }
}

// Public site address for links. On Vercel the real production domain is provided automatically,
// so a mistyped APP_URL cannot produce dead links.
export const appUrl = () => {
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return (vercel ? `https://${vercel}` : process.env.APP_URL || 'http://localhost:3000').replace(/\/$/, '');
};
