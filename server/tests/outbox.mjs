// Loaded before index.js by server.test.js: what the mail sender (mailer.js) gives to Resend is printed here instead of leaving the computer.
const real = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  if (String(url) !== 'https://api.resend.com/emails') return real(url, init);
  if (init.headers.Authorization !== 'Bearer key-for-tests') return new Response('{}', { status: 401 });
  const { to, subject } = JSON.parse(init.body); console.log(`\n--- email to ${to}\n    ${subject}\n---`); return Response.json({ id: 'test' });
};
