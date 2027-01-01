// The email sender the accounts API needs on a real site (README: accounts({ mail })).
// Real email through Resend when RESEND_API_KEY is set; otherwise codes print to the log.
import { consoleMail } from './accounts/mail.js';

export const mail = process.env.RESEND_API_KEY
  ? async ({ to, subject, text, headers }) => {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: process.env.MAIL_FROM || 'alts.sc <onboarding@resend.dev>', to, subject, text, headers }),
      });
      if (r.status >= 400) throw new Error('mail ' + r.status + ' ' + (await r.text()));
    }
  : consoleMail();
