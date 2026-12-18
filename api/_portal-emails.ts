/**
 * Client emails sent from more than one place, kept here once so the copies
 * cannot drift.
 *
 * The client portal invite: "Your client portal is ready". Sent when Vero
 * creates a full booking (api/admin/_portals-create.ts) and again from
 * Resend Invite on the record (api/admin/_resend-invite.ts). It used to be
 * copied word for word into both files; one copy now, so the two can never
 * drift.
 */

import {
  emailButton,
  emailFallbackLink,
  emailKicker,
  emailLayout,
  emailLink,
  emailP,
  emailPanel,
  emailPassword,
  emailSignOff,
  esc,
} from './_email-layout.js';

export function buildInviteText(firstName: string, inviteUrl: string): string {
  const greeting = firstName ? `Hi ${firstName},` : 'Hi there,';
  const portalUrl = `${new URL(inviteUrl).origin}/portal`;
  return `${greeting}

Your client portal with Vero Photography is ready. Click the link below to confirm your booking details and pick a password:

${inviteUrl}

This link is valid for 14 days and works once, to set your password. After that, sign in any time at ${portalUrl} with this email and your password.

Inside, you'll be able to review and sign your contract, track your balance, and (once it's ready) view your photo gallery.

Looking forward to working with you,
Veronika`;
}

export function buildInviteHtml(firstName: string, inviteUrl: string): string {
  // The setup link works once. Saying where to go AFTER it is what was missing
  // when a client came back to this email to pay and found it dead (2026-10-15).
  const portalUrl = `${new URL(inviteUrl).origin}/portal`;
  return emailLayout({
    title: 'Your client portal is ready',
    preheader: 'Confirm your booking details and pick a password.',
    body:
      emailKicker('Client portal') +
      emailP(`Hi ${esc(firstName) || 'there'},`) +
      emailP('Your client portal is ready. Click below to confirm your booking details and pick a password:') +
      emailButton(inviteUrl, 'Set up your portal') +
      emailFallbackLink("This link is valid for 14 days. If the button doesn't work, paste this URL into your browser:", inviteUrl) +
      emailP(
        `The link works once, to set your password. After that, sign in any time at ${emailLink(portalUrl, portalUrl.replace(/^https?:\/\//, ''))} with this email and your password.`,
        { small: true, muted: true },
      ) +
      emailP("Inside you'll be able to review and sign your contract, track your balance, and (once it's ready) view your photo gallery.") +
      emailSignOff('Looking forward to working with you,', 'Veronika'),
  });
}

/**
 * The gallery-only "Your photos are ready" body. Sent by
 * api/admin/_portals-create.ts when a gallery-only booking is created with
 * its photos, and by api/admin/_portal-deliver.ts when Vero delivers later.
 */
export function photosReadyHtml(
  firstName: string | null,
  directUrl: string,
  siteOrigin: string,
  galleryPassword: string,
  expLabel: string,
): string {
  return emailLayout({
    title: 'Your photos are ready',
    preheader: `Your gallery is online until ${expLabel}.`,
    body:
      emailKicker('Your photos') +
      emailP(`Hi ${esc(firstName) || 'there'},`) +
      emailP('Your photos are ready ✨') +
      emailButton(directUrl, 'Open my gallery') +
      emailFallbackLink("If the button doesn't work, paste this into your browser:", directUrl) +
      emailPanel(
        `Or, go to ${emailLink(`${siteOrigin}/portal/pass`, `${siteOrigin}/portal/pass`)} and enter:<br>Password: ${emailPassword(galleryPassword)}`,
      ) +
      emailP(`The gallery will stay online until <strong>${esc(expLabel)}</strong>. Please download and back up your favourites before then.`, { small: true, muted: true }) +
      emailP('If you have any questions or want to order prints, just reply to this email.') +
      emailSignOff('Warmly,', 'Veronika'),
  });
}
