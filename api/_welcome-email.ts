/**
 * Welcome email, fired after an exit-intent popup signup.
 * Warm, short, includes a unique 10%-off code the recipient mentions at booking.
 *
 * Reuses the shared Resend sender from _auto-reply.ts so both transactional
 * emails go out from one sender identity with one code path.
 */

import {
  sendEmail,
  escapeHtml,
  INSTAGRAM_URL,
  WHATSAPP_URL,
  WHATSAPP_PHONE,
} from './_auto-reply.js';
import {
  emailButton,
  emailLayout,
  emailLink,
  emailP,
  emailPanel,
  emailRule,
  emailSignOff,
} from './_email-layout.js';

export interface WelcomePayload {
  email: string;
  discountCode: string;
}

export function buildWelcomeHtml(data: WelcomePayload): string {
  const safeCode = escapeHtml(data.discountCode);
  const gift =
    `<p style="margin:0 0 6px;font-size:11px;font-weight:500;letter-spacing:0.24em;text-transform:uppercase;color:#8a6a2f;text-align:center;">Your Welcome Gift</p>` +
    `<p style="margin:0 0 14px;font-family:'Cormorant Garamond',Georgia,serif;font-size:32px;line-height:1.15;color:#1c1916;text-align:center;">10% off your next session</p>` +
    `<p style="margin:0 0 8px;font-size:10px;font-weight:500;letter-spacing:0.2em;text-transform:uppercase;color:#8a6a2f;text-align:center;">Use Code</p>` +
    `<p style="margin:0;text-align:center;"><span style="display:inline-block;background:#ffffff;border:1px solid #e6ddcf;border-radius:999px;padding:10px 22px;font-size:18px;font-weight:500;letter-spacing:0.14em;color:#1c1916;">${safeCode}</span></p>`;
  return emailLayout({
    title: 'A little welcome from Vero Photography',
    preheader: 'Here is a small thank-you: 10% off your next session.',
    footnote:
      "You received this because you signed up at vero.photography. This is a one-time welcome, I don't run a regular newsletter. If you didn't sign up, just delete and ignore.",
    body:
      emailP('Hi there,') +
      emailP("Thanks for stopping by, that genuinely means a lot. I'm Veronika, the photographer behind everything you've been browsing.") +
      emailP("Here's a small thank-you to keep me in mind for whenever you're ready:") +
      emailPanel(gift) +
      emailP("Just mention this code when you book: wedding, portrait, family, maternity, anything. I'll take care of the rest.") +
      emailButton('https://vero.photography/contact', 'Book a Session') +
      emailSignOff('Talk soon,', 'Veronika') +
      emailRule() +
      emailP('Want to reach me directly?', { small: true, muted: true, tight: true }) +
      emailP(
        `Instagram: ${emailLink(INSTAGRAM_URL, '@vero.art.photo')}<br>WhatsApp: ${emailLink(WHATSAPP_URL, WHATSAPP_PHONE)}`,
        { small: true },
      ),
  });
}

export function buildWelcomeText(data: WelcomePayload): string {
  return `Hi there,

Thanks for stopping by, that genuinely means a lot. I'm Veronika, the photographer behind everything you've been browsing.

Here's a small thank-you to keep me in mind for whenever you're ready:

  10% OFF YOUR NEXT SESSION
  Code: ${data.discountCode}

Just mention this code when you book: wedding, portrait, family, maternity, anything. I'll take care of the rest.

Book a session: https://vero.photography/contact

Talk soon,
Veronika

---
Vero Photography

Want to reach me directly?
  Instagram: ${INSTAGRAM_URL}
  WhatsApp: ${WHATSAPP_PHONE} (${WHATSAPP_URL})

You received this because you signed up at vero.photography. This is a one-time welcome, not a regular newsletter. If you didn't sign up, just delete and ignore.
`;
}

export async function sendWelcomeEmail(data: WelcomePayload): Promise<{ id: string }> {
  return sendEmail({
    to: data.email,
    subject: `Your 10% off, a little welcome from Vero Photography`,
    text: buildWelcomeText(data),
    html: buildWelcomeHtml(data),
  });
}
