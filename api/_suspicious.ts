/**
 * Which conversations look like a scam, read from the stored messages.
 *
 * The rules live in src/data/suspicious-message.ts; this only feeds them. Both
 * functions are allowed to fail quietly: the inbox and the reply engine must
 * never go down over a warning.
 */
import type { getDb } from './_db.js';
import { suspiciousMessage, type SuspicionReason } from '../src/data/suspicious-message.js';

type Sql = ReturnType<typeof getDb>;

interface Row {
  conversation_id: string;
  platform: string;
  external_user_id: string;
  contact_name: string | null;
  body: string;
}

const judge = (r: Row) =>
  suspiciousMessage(r.body, {
    name: r.contact_name,
    address: r.platform === 'email' ? r.external_user_id : null,
  });

/**
 * Every flagged conversation, for the list's badge. Mail already folded into
 * Promotional is left out: it is most of the text in the database, and it is
 * already out of the way. Opening one of those threads still checks it.
 */
export async function suspiciousConversations(sql: Sql): Promise<Map<string, SuspicionReason>> {
  const out = new Map<string, SuspicionReason>();
  try {
    const rows = (await sql`
      SELECT m.conversation_id, c.platform, c.external_user_id, c.contact_name,
             LEFT(m.body, 8000) AS body
      FROM messages m
      JOIN conversations c ON c.id = m.conversation_id
      WHERE m.direction = 'inbound'
        AND COALESCE(c.is_promotional, COALESCE(c.summary_json->>'classification', '') = 'spam-or-unrelated') = FALSE
        AND m.body ~* 'https?://|code|check|cheque'
    `) as Row[];
    for (const r of rows) {
      if (out.has(r.conversation_id)) continue;
      const reason = judge(r);
      if (reason) out.set(r.conversation_id, reason);
    }
  } catch (err) {
    console.warn('[suspicious] list check failed:', err);
  }
  return out;
}

/** One conversation, before anything is written to the person in it. */
export async function conversationSuspicion(sql: Sql, conversationId: string): Promise<SuspicionReason | null> {
  try {
    const rows = (await sql`
      SELECT m.conversation_id, c.platform, c.external_user_id, c.contact_name,
             LEFT(m.body, 8000) AS body
      FROM messages m
      JOIN conversations c ON c.id = m.conversation_id
      WHERE m.conversation_id = ${conversationId} AND m.direction = 'inbound'
    `) as Row[];
    for (const r of rows) {
      const reason = judge(r);
      if (reason) return reason;
    }
  } catch (err) {
    console.warn('[suspicious] thread check failed:', err);
  }
  return null;
}
