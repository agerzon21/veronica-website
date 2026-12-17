/**
 * The admin's colours for KINDS of thing, so a glance says what a row is about
 * before a word of it is read (Alex, 2026-12-17: "everything just seems to
 * blend in", when every icon, chip, bar and avatar was the same cream and gold).
 *
 * One hue per kind, the same everywhere: money in is green, money still owed
 * is terracotta, contracts are blue, photographs are plum, messages are teal,
 * sessions are indigo. Gold is kept for what Vero can PRESS (buttons, the page
 * she is on), so it still means "this does something".
 *
 * Every `fg` is at least 4.7:1 on its own `bg` and 5.7:1 on white, so they are
 * safe for small text. `solid` is for bars and dots, never for words.
 */
import type { ActionReason } from './adminClients';

export interface Tone {
  fg: string;
  bg: string;
  solid: string;
}

export const TONES = {
  money: { fg: '#23744a', bg: '#e2f1e7', solid: '#3a9465' },
  owed: { fg: '#ad461b', bg: '#fbe7da', solid: '#c4552c' },
  contract: { fg: '#2c5b96', bg: '#e2ebf7', solid: '#4b7cc0' },
  photos: { fg: '#77408c', bg: '#f1e6f5', solid: '#9a62b0' },
  messages: { fg: '#1b6e6a', bg: '#dbefed', solid: '#34918c' },
  session: { fg: '#4b4f98', bg: '#e8e8f6', solid: '#6c70bd' },
} satisfies Record<string, Tone>;

/** What a follow-up is about, as a colour. */
export const toneOfReason = (reason: ActionReason): Tone =>
  reason === 'deliver' ? TONES.photos : reason === 'unsigned' ? TONES.contract : TONES.owed;

/**
 * A person's own colour, for their initials. Picked from the name, so the same
 * client is the same colour in Clients, Messages and their record, and two
 * clients side by side are usually different. Soft enough that a list of them
 * reads as a list, not as a warning.
 */
const PEOPLE: Tone[] = [
  { fg: '#2f6a47', bg: '#e3efe6', solid: '' },
  { fg: '#2e5a8c', bg: '#e1ebf6', solid: '' },
  { fg: '#93394d', bg: '#f7e4e7', solid: '' },
  { fg: '#5d4691', bg: '#ece6f5', solid: '' },
  { fg: '#74561c', bg: '#f3e9d4', solid: '' },
  { fg: '#1e6b68', bg: '#dcefee', solid: '' },
  { fg: '#934420', bg: '#f6e6dc', solid: '' },
];

export const personTone = (name: string): Tone => {
  // FNV-1a, with a final mix: a plain *31 hash put most short names on two
  // neighbouring colours.
  let h = 0x811c9dc5;
  for (const ch of name.trim().toLowerCase()) h = Math.imul(h ^ ch.codePointAt(0)!, 0x01000193) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 0;
  h = (h ^ (h >>> 12)) >>> 0;
  return PEOPLE[h % PEOPLE.length];
};
