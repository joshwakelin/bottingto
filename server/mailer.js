// The email sender the accounts API needs on a real site (README: accounts({ mail })).
// One path: real email through Resend. Set RESEND_API_KEY (and MAIL_FROM) in server/.env.
export const mail = async ({ to, subject, text, headers }) => {
  const key = process.env.RESEND_API_KEY;
  if (!key) throw new Error('RESEND_API_KEY is not set');
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: process.env.MAIL_FROM || 'alts.sc <noreply@alts.sc>', to, subject, text, headers }),
  });
  if (r.status >= 400) throw new Error('mail ' + r.status + ' ' + (await r.text()));
};
