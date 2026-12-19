/**
 * Which conversations count as NEW: the ones that notify the admin app and
 * make up the number on Messages, Today's list of who is waiting and the
 * badge on the app icon.
 *
 * Alex, 2026-12-18: Vero opened the admin to "33 new messages" and it was
 * spam and personal mail. "Only things from clients." The inbox itself still
 * shows every thread exactly as before; this only decides what is announced
 * and counted.
 *
 * The order matters, and every step fails OPEN (a thread counts) unless
 * something says otherwise, because a client who never gets a ping costs a
 * booking and an extra ping costs a glance.
 *
 *   1. Vero's own marks win: Personal (is_personal) or Promotional
 *      (is_promotional = TRUE) never count. Her thumb is the authority, even
 *      on a thread that belongs to a client.
 *   2. A known client always counts: the thread is linked to a booking, its
 *      email address is a client's, or it came in through the contact form.
 *      A classifier calling a client "personal" or a pitch, or a scam rule
 *      tripping on "check", does not silence a client.
 *   3. Otherwise a likely scam does not count.
 *   4. Otherwise the AI summary's classification decides: personal and
 *      spam-or-unrelated do not count. Spam is overridden when Vero pressed
 *      "show in main inbox" (is_promotional = FALSE), which is her saying it
 *      is not spam.
 *   5. Everything else counts: booking-inquiry, existing-client,
 *      general-question, collaboration-offer, unclear, and a thread nobody
 *      has classified.
 *
 * Collaboration offers count on purpose (2026-12-18). Of the ten Vero had
 * not marked Personal, half were pitches (editing, marketing, directories)
 * but the rest were work: a last-minute wedding gig, a farm offered as a
 * location, a photographer wanting to shoot together. About one a month;
 * a missed paid gig costs more than that many pings. Vero's Promotional
 * mark still silences any one of them.
 */
import type { getDb } from './_db.js';

type Sql = ReturnType<typeof getDb>;

/** Classifications that are not a client writing (see _messages-summary.ts). */
export const NOT_FROM_A_CLIENT: readonly string[] = ['personal', 'spam-or-unrelated'];

export interface ThreadFacts {
  /** Linked to a booking, a client's email address, or a contact form enquiry. */
  known_client: boolean;
  is_personal: boolean | null;
  /** NULL = no opinion (the classifier decides), TRUE = hide, FALSE = show. */
  is_promotional: boolean | null;
  classification: string | null;
  /** A scam rule matched one of its messages (api/_suspicious.ts). */
  suspicious: boolean;
}

export function countsAsNew(t: ThreadFacts): boolean {
  if (t.is_personal === true) return false;
  if (t.is_promotional === true) return false;
  if (t.known_client) return true;
  if (t.suspicious) return false;
  const cls = t.classification ?? '';
  if (cls === 'spam-or-unrelated') return t.is_promotional === false;
  if (NOT_FROM_A_CLIENT.includes(cls)) return false;
  return true;
}

/**
 * Whether a new message on this thread should wait for a classification
 * before deciding to notify: only an unknown sender with no verdict yet, or
 * one the classifier could not place. A thread already judged keeps its
 * verdict until Vero opens it (the summary is rebuilt then), so a long
 * personal thread is not re-read by the model on every message.
 */
export function needsClassification(t: Omit<ThreadFacts, 'suspicious'>): boolean {
  if (t.is_personal === true || t.is_promotional === true || t.known_client) return false;
  return !t.classification || t.classification === 'unclear';
}

/**
 * The ids, among `ids` (or among every conversation when null), that belong
 * to a known client. One query, so the list endpoint and the push path agree.
 */
export async function knownClientThreads(sql: Sql, ids: string[] | null): Promise<Set<string>> {
  const rows = (
    ids === null
      ? await sql`
          SELECT c.id FROM conversations c
          WHERE c.linked_client_portal_id IS NOT NULL
             OR (c.platform = 'email' AND EXISTS (
                  SELECT 1 FROM client_portals p
                  WHERE p.client_email IS NOT NULL AND LOWER(p.client_email) = LOWER(c.external_user_id)))
             OR EXISTS (
                  SELECT 1 FROM contact_submissions s
                  WHERE s.conversation_id = c.id
                     OR (c.platform = 'email' AND LOWER(s.email) = LOWER(c.external_user_id)))
        `
      : ids.length === 0
        ? []
        : await sql`
            SELECT c.id FROM conversations c
            WHERE c.id = ANY(${ids}::uuid[])
              AND (
                c.linked_client_portal_id IS NOT NULL
                OR (c.platform = 'email' AND EXISTS (
                     SELECT 1 FROM client_portals p
                     WHERE p.client_email IS NOT NULL AND LOWER(p.client_email) = LOWER(c.external_user_id)))
                OR EXISTS (
                     SELECT 1 FROM contact_submissions s
                     WHERE s.conversation_id = c.id
                        OR (c.platform = 'email' AND LOWER(s.email) = LOWER(c.external_user_id)))
              )
          `
  ) as Array<{ id: string }>;
  return new Set(rows.map((r) => r.id));
}

interface FactRow {
  id: string;
  is_personal: boolean | null;
  is_promotional: boolean | null;
  classification: string | null;
}

/** Facts for one conversation, or null when it does not exist. */
export async function threadFacts(sql: Sql, conversationId: string): Promise<ThreadFacts | null> {
  const rows = (await sql`
    SELECT c.id, c.is_personal, c.is_promotional, c.summary_json->>'classification' AS classification
    FROM conversations c WHERE c.id = ${conversationId} LIMIT 1
  `) as FactRow[];
  const r = rows[0];
  if (!r) return null;
  const known = await knownClientThreads(sql, [r.id]);
  const { conversationSuspicion } = await import('./_suspicious.js');
  const suspicious = known.has(r.id) ? false : Boolean(await conversationSuspicion(sql, r.id).catch(() => null));
  return {
    known_client: known.has(r.id),
    is_personal: r.is_personal,
    is_promotional: r.is_promotional,
    classification: r.classification,
    suspicious,
  };
}

/**
 * How many threads with unread messages count as new: the badge on the app
 * icon, and the same number the admin shows on Messages.
 */
export async function unreadClientThreads(sql: Sql): Promise<number> {
  const rows = (await sql`
    SELECT c.id, c.is_personal, c.is_promotional, c.summary_json->>'classification' AS classification
    FROM conversations c WHERE c.unread_count > 0
  `) as FactRow[];
  if (rows.length === 0) return 0;
  const known = await knownClientThreads(
    sql,
    rows.map((r) => r.id),
  );
  const { conversationSuspicion } = await import('./_suspicious.js');
  let n = 0;
  for (const r of rows) {
    const base = {
      known_client: known.has(r.id),
      is_personal: r.is_personal,
      is_promotional: r.is_promotional,
      classification: r.classification,
    };
    // The scam check reads every message of the thread, so only ask it when
    // the answer could change the count.
    if (!countsAsNew({ ...base, suspicious: false })) continue;
    const suspicious = base.known_client
      ? false
      : Boolean(await conversationSuspicion(sql, r.id).catch(() => null));
    if (countsAsNew({ ...base, suspicious })) n += 1;
  }
  return n;
}
