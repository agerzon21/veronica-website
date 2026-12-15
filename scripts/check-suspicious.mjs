/**
 * The scam warning in Messages, checked in the build.
 *
 *   node scripts/check-suspicious.mjs
 *
 * Two halves, and the second matters as much as the first: what must be
 * caught, and the ordinary mail that must never be. A warning that fires on
 * real couples is one Vero learns to ignore.
 *
 * The link shapes come from the real inbox; names and addresses are made up,
 * because this repository is public. Before loosening a rule, run it over the
 * stored messages as well.
 *
 * Transpiled in memory for the reason in check-phone-numbers.mjs.
 */
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/data/suspicious-message.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText;
const { suspiciousMessage } = await import('data:text/javascript;base64,' + Buffer.from(js, 'utf8').toString('base64'));

let failed = 0;
let ran = 0;
const is = (want, label, text, sender = {}) => {
  ran += 1;
  const got = suspiciousMessage(text, sender);
  if (got === want) return;
  failed += 1;
  console.error(`  FAIL ${label}: wanted ${want}, got ${got}`);
};

const stranger = { name: 'Sam Lead', address: 'samlead@gmail.com' };
const dm = { name: 'sam.lead' };

// ── must be caught ──
is('your_address', 'SharePoint bait with her address in the link',
  'SharePoint\n\nShared Wedding Events\n\n<http://webmail.example.com/#NOP>SEE DOCUMENT\n<https://bad-host.example/?e=vero@vero.photography>', stranger);
is('your_address', 'the same, encoded',
  'Open this https://bad-host.example/?e=vero%40vero.photography', stranger);
is('fake_document', 'SharePoint bait without her address',
  'SharePoint\n\nShared Wedding Events\n\nSEE DOCUMENT\n<https://bad-host.example/x>', stranger);
is('fake_document', 'DocuSign bait',
  'DocuSign: please review document https://sign-here.example/abc', stranger);
is('account_threat', 'Instagram copyright scam in a DM',
  'Your account has violated copyright and will be deleted. Appeal here: https://appeal-form.example/ig', dm);
is('account_threat', 'Instagram named, by email',
  'Your Instagram account will be suspended in 24 hours. Verify: https://help-center.example', stranger);
is('impersonation', 'a company name on a private address',
  'We noticed a problem, see https://pay-help.example', { name: 'PayPal Support', address: 'billing8812@gmail.com' });
is('disguised_link', 'look-alike host', 'Hello https://instagram-appeal.com/login', dm);
is('disguised_link', 'raw numbers', 'My venue: http://185.22.10.4/venue', stranger);
is('disguised_link', 'name@host', 'See https://vero.photography@bad-host.example/x', stranger);
is('program_download', 'a program', 'Our mood board: https://files.example/moodboard.exe', stranger);
is('code_request', 'login code', 'Hey, can you send me the verification code you just got?', dm);
is('overpayment', 'fake check',
  "I will mail you a check for $2,500. Keep your fee and send the rest to my wedding planner, they don't take cards.", stranger);

// ── must never be ──
is(null, 'no link at all', 'Hi! Are you available September 11, 2027?', stranger);
is(null, 'venue and inspiration links',
  'Our venue is https://www.illeagletaphouse.com and I love https://pin.it/abc and https://youtu.be/xyz', stranger);
is(null, 'a real Google doc', 'Here is our timeline in Google Docs, view the document: https://docs.google.com/document/d/1', stranger);
is(null, 'a real Dropbox', 'Dropbox shared a file: https://www.dropbox.com/s/1', stranger);
is(null, 'an Outlook-wrapped venue link, which carries her address',
  'Venue: https://nam12.safelinks.protection.outlook.com/?url=https%3A%2F%2Fvenue.example%2F&data=05%7C02%7Cvero%40vero.photography%7Cabc', stranger);
is(null, 'an Outlook signature', 'See you then!\nGet Outlook for iOS<https://aka.ms/o0ukef>', stranger);
is(null, 'a gallery link of ours', 'Is this right? https://vero.photography/portal/pass?e=vero@vero.photography', stranger);
is(null, "a newsletter's own unsubscribe link",
  'Unsubscribe https://mail.weddingco.example/u?e=vero@vero.photography', { name: 'Wedding Co', address: 'news@weddingco.example' });
is(null, 'PayPal itself', 'Your PayPal account password expires, see https://www.facebook.com/paypal',
  { name: 'PayPal', address: 'noreply@news.paypal.com' });
is(null, 'a groom called Chase', 'Our site: https://theknot.com/us/chase-and-amy', { name: 'Chase Miller', address: 'chasem@gmail.com' });
is(null, 'a company warning her about codes', 'Never share your verification code with anyone. https://example.com', stranger);
is(null, 'paying by check, plainly', 'Can I mail you a check for the retainer?', stranger);
is(null, 'a planner who pays', 'My mom will pay the balance by certified check. Our planner is Dana.', stranger);

if (failed) {
  console.error(`\ncheck-suspicious: ${failed} of ${ran} failed. See src/data/suspicious-message.ts.`);
  process.exit(1);
}
console.log(`check-suspicious: ${ran} messages judged as expected.`);
