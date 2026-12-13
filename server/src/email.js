// Brevo's API, over HTTPS. Render's free plan blocks the ports email servers
// use, so sending through Gmail directly wouldn't work there.
const BREVO = "https://api.brevo.com/v3/smtp/email";
// So a call that hangs can't hold up the reminders after it.
const TIMEOUT = 10 * 1000;

// Sends an email through Brevo. Without BREVO_API_KEY, like on a laptop, it
// prints the email instead, so you can see what would have gone out.
export async function sendEmail({ to, subject, text, html }) {
  const { BREVO_API_KEY, EMAIL_FROM } = process.env;
  if (!BREVO_API_KEY) {
    console.log(`Email to ${to}: ${subject}\n${text}\n`);
    return;
  }

  const res = await fetch(BREVO, {
    method: "POST",
    headers: {
      "api-key": BREVO_API_KEY,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender: { name: "Habit Tracker", email: EMAIL_FROM },
      to: [{ email: to }],
      subject,
      htmlContent: html,
      textContent: text,
    }),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) {
    throw new Error(`Brevo answered ${res.status}: ${await res.text()}`);
  }
}
