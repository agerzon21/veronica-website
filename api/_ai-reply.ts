/**
 * AI reply engine for the Vero messaging assistant.
 *
 * Called from the Instagram webhook after a new inbound message is
 * persisted. Runs through a series of guardrails before generating,
 * then generates a reply via GPT-4o-mini, sends it via the IG API,
 * and stores the outbound message row.
 *
 * The pipeline:
 *   1. Check global kill switch (system_state.messaging_ai_state)
 *   2. Check per-conversation ai_enabled toggle
 *   3. Check dedup: any outbound msg after this inbound already?
 *      (auto-send channels only, see note in the code)
 *   4. Check rate limit: any AI msg from us in the last 5 min?
 *      (auto-send channels only)
 *   5. Detect booking COMMITMENT (deposit/contract/"book it") → send
 *      bridge, disable AI, done. Pricing questions and date mentions
 *      deliberately do NOT bridge, they go to the model.
 *   6. Detect spam (last 3 inbounds too similar) → send bridge, disable AI, done
 *   7. Detect wrap-up trigger (>= MAX_AI_MSGS AI replies already)
 *      → send wrap-up handoff, disable AI, done
 *   8. Load ai_context rows + last N messages for context
 *   9. Call OpenAI with a system prompt + conversation history
 *  10. Send the reply via IG API
 *  11. Persist the outbound message row (direction=outbound, sender=ai)
 *
 * Every skip / escalation path logs a reason so we can trace behavior
 * without dumping full messages. Everything Vero can edit lives in
 * ai_context; hardcoded meta-framing keeps her from accidentally
 * unmaking the safety rails via the UI.
 *
 * A note on that split, learned the hard way: the rails must forbid
 * only what is genuinely unsafe. They previously banned quoting any
 * price and making any suggestion, which meant the pricing Vero had
 * carefully entered could never be used, and no amount of coaching
 * through the Assistant tab could change it, her edits land in
 * ai_context, which the hardcoded rules overrode. If Vero is asking
 * for behavior the rails prohibit, the rails are what need revisiting.
 */

import OpenAI from 'openai';
import { stripSubjectHeader } from './_subject-strip.js';
import { conversationSuspicion } from './_suspicious.js';
import { applyHouseStyle, WRITING_RULES_CATEGORY } from './_house-style.js';
import { paymentFactsForCustomerReplies } from '../src/data/payment-handles.js';
import { bookingOwedTotal, salesTaxModeOf } from '../src/data/sales-tax.js';
import {
  borrowedPrices,
  businessFactsForCustomerReplies,
  forbiddenClaims,
  unknownsForCustomerReplies,
  type ForbiddenClaim,
} from './_business-facts.js';
import { datesBlock, easternToday, falsePastClaim, mentionedDates, type MentionedDate } from './_date-check.js';
import { getDb } from './_db.js';
import { sendIgTextMessage } from './_ig-send.js';

// GPT-4o-mini is fast, cheap, and plenty smart for concierge-style
// short replies. ~$0.15/1M input tokens, ~$0.60/1M output, a typical
// reply is well under a cent.
const OPENAI_MODEL = 'gpt-4o-mini';

// After this many AI replies in a conversation, send the wrap-up
// handoff and disable AI. Prevents the bot from having infinite
// conversations that could deliver bad info OR waste API tokens.
const MAX_AI_MSGS_PER_CONVO = 6;

// Minimum gap between AI replies in the same conversation. Prevents
// spam/bursts if the webhook fires multiple times or messages arrive
// in quick succession.
const MIN_GAP_MS_BETWEEN_AI = 60_000; // 60 seconds

// How many recent messages to feed the AI as conversation history.
//
// This was 12, which is roughly six exchanges, and a real booking thread
// runs far longer than that. Anything older simply did not exist as far as
// the model was concerned, so a draft would ask a customer for their date,
// their hours and their guest count having been told all three twenty
// messages earlier. That is the single thing Vero has complained about most.
//
// Two changes fix it together, and neither works alone. This window widens
// to cover an ordinary negotiation outright, and conversationSummaryBlock
// injects what the summariser already extracted from the ENTIRE thread, so
// anything that still falls off the end arrives as established fact instead
// of as a question to ask again. Thirty messages of an inbox thread is a few
// thousand tokens against a model with a six-figure window: the token cost
// this constant was protecting stopped being the binding constraint years
// ago, and a re-asked question costs a booking.
const HISTORY_CONTEXT_MESSAGES = 30;

/**
 * COMMITMENT keywords only, the point where money or a firm date is
 * actually being locked in, which Vero must handle herself.
 *
 * Deliberately much narrower than it used to be. The old list included
 * 'price', 'cost', 'how much', 'rate', 'package', 'available', i.e. the
 * ordinary questions every prospective client opens with. Bridging those
 * meant the assistant refused to answer exactly the questions Vero had
 * loaded pricing data into the knowledge base to answer, and then
 * switched itself off. Those now flow to the model, which quotes RANGES
 * from KNOWN FACTS and gathers the variables a real quote depends on.
 *
 * What stays here is genuinely transactional: deposits, contracts,
 * invoices, and explicit "I want to book" intent.
 */
const BOOKING_INTENT_KEYWORDS = [
  // English
  'deposit', 'retainer', 'contract', 'invoice', 'pay', 'payment',
  'book it', 'book you', 'book her', 'booking form', 'lock in', 'reserve',
  'sign up', 'put down',
  // Russian
  'предоплата', 'аванс', 'забронировать', 'бронирование', 'договор',
  'оплатить', 'оплата', 'внести',
];

// Date pattern regex, catches month names, ISO dates, "the 12th",
// "next weekend", "this saturday", etc.
//
// No longer a bridge trigger. A date mention is ordinary in a first
// message ("we're thinking sometime in May") and bridging on it meant
// refusing to engage with most real inquiries. It now raises the
// never-confirm-availability rail inside the prompt instead.
const DATE_INTENT_PATTERNS: RegExp[] = [
  // Month names (English + Russian) + optional day
  /\b(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|jun(e)?|jul(y)?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\b/i,
  /\b(январ|феврал|март|апрел|мая|июн|июл|август|сентябр|октябр|ноябр|декабр)/i,
  // ISO dates (2026-08-12)
  /\b\d{4}-\d{2}-\d{2}\b/,
  // Numeric dates (8/12, 8-12-2026, 12.08)
  /\b\d{1,2}[/\-.]\d{1,2}([/\-.]\d{2,4})?\b/,
  // "12th", "3rd", "1st"
  /\b\d+(st|nd|rd|th)\b/i,
  // Relative dates
  /\b(today|tomorrow|next (week|weekend|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|this (weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/i,
  /\b(завтра|послезавтра|на выходн|в субботу|в воскресенье|на следующ)/i,
];

// Agency / solicitation / spam patterns. These are the sales pitches
// that flood every creator's DMs, web design agencies claiming her
// site is "outdated", SEO shops, marketing services, crypto pitches,
// bogus "collab" offers with a link. The right response is SILENCE:
// no reply, no bridge (which would just confirm the account is live
// and hand them a target). Match is broad-and-generous on purpose
// false positives here are extremely cheap (Vero can toggle AI back
// on and reply manually if she wants) while false negatives are the
// context-deaf "great! for pricing…" reply that embarrasses her.
const SPAM_SOLICITATION_PATTERNS: RegExp[] = [
  // "Your website is outdated / we can modernize"
  /\b(your|the) (website|site) (is )?(outdated|old|slow|not optimi[sz]ed)/i,
  /\b(modernize|redesign|revamp|rebuild) (your|the) (website|site)/i,
  /\bfree (website|site|seo) (audit|review|check)/i,

  // Agency / service selling ("we specialize in", "we help X grow", "we design")
  /\bwe (specialize|specialise) in\b/i,

  // FREELANCER pitches, the same solicitation in the first person.
  // Every pattern here used to assume "we", so a solo editor writing
  // "Hello! I'm a professional photo editor, I specialize in colour
  // correction..." sailed straight through. That flavor is the single
  // most common junk DM a photographer gets.
  /\bi (specialize|specialise) in\b/i,
  /\bi(?:'m| am)?\s+a\s+(professional\s+)?(photo|video|image|wedding|event)\s*(editor|retoucher)/i,
  /\b(photo|video|image)\s*(editor|editing|retouch(ing|er)?)\b[\s\S]{0,60}\b(\d+\+?\s*years?|experience|service)/i,
  /\bi (came across|noticed|found) your (instagram|profile|account|page|work|website)/i,
  /\bi(?:'d| would) love to (help|work with|collaborate)/i,
  /\b(color|colour) correction\b/i,
  /\bskin retouch(ing)?\b/i,
  /\bbackground (cleanup|removal)\b/i,
  /\bwe (help|design|build|create|make) (websites?|brands?|logos?|content|videos?|clients?|businesses?|companies)/i,
  /\bwe (are|are a|are an)\s+\w+\s+(agency|studio|team|company|firm)/i,
  /\bour (agency|studio|team|portfolio|services|clients?|work)\b/i,

  // "Just reply YES / reply DM for X", classic mass-DM CTA
  /\b(just )?reply ["']?(yes|y|dm|info|more|details)["']?\b/i,
  /\bcomment ["']?(yes|info|more|details)["']?\b/i,

  // SEO / marketing / lead-gen solicitations
  /\b(seo|search engine optimi[sz]ation|google (ranking|visibility|traffic))\b/i,
  /\b(lead generation|leads for you|more (leads|clients|bookings|inquiries))\b/i,
  /\b(digital marketing|social media (management|marketing)|content strategy)/i,

  // Crypto / investment / MLM
  /\b(crypto|bitcoin|forex|trading|investment opportunity|passive income|financial freedom)\b/i,
  /\b(earn|make) \$?\d+.*\b(per|a|\/) ?(day|week|month|hour)/i,

  // "We noticed your account / came across your profile", cold outreach opener
  /\bwe (noticed|came across|found|discovered) (your|the) (account|profile|website|instagram|page)/i,

  // Bulk collab bait ("we'd love to collaborate", link included)
  /\b(collab|collaborate|partnership) .*(https?:\/\/|www\.)/i,

  // Russian equivalents
  /\bваш сайт (устарел|устаревш|не оптимизирован)/i,
  /\bмы специализируемся\b/i,
  /\bмы (помогаем|создаём|разрабатываем) (сайт|бренд|логотип|контент)/i,
  /\bбесплатн(ый|ая|ое) (аудит|анализ) сайт/i,
  /\bпросто напишите ["']?да["']?/i,
];


export interface ReplyResult {
  action:
    | 'sent-ai-reply'
    // Email: written but deliberately NOT delivered, awaiting Vero.
    | 'drafted-ai-reply'
    | 'skipped-draft-pending'
    | 'sent-booking-bridge'
    | 'sent-wrap-up'
    | 'sent-spam-bridge'
    | 'skipped-global-kill'
    | 'skipped-convo-disabled'
    | 'skipped-personal'
    // A message in the thread looks like a scam (src/data/suspicious-message.ts).
    | 'skipped-suspicious'
    | 'skipped-already-replied'
    | 'skipped-rate-limit'
    | 'skipped-casual-message'
    | 'skipped-spam-solicitation'
    // Judged not to be a business message at INBOUND time, see
    // classifyInboundRelevance. Distinct from skipped-personal, which is
    // Vero's manual flag on the whole conversation.
    | 'skipped-not-business'
    // Cross-invocation race, another Vercel lambda already claimed
    // the ai_reply_intents row for this inbound (Meta shipped two
    // POSTs milliseconds apart to two different lambdas). See
    // db/migrations/015-ai-reply-intents.sql for the mechanism.
    | 'skipped-concurrent-run'
    // The reply said something it must not (a date wrongly called past, a
    // borrowed price, an invented photo count...) twice running, so instead
    // of sending it the handoff went out and Vero takes over. See
    // replyProblems.
    | 'escalated-blocked-reply'
    | 'error-send-failed'
    | 'error-generation-failed';
  reason?: string;
  outboundBody?: string;
}

interface Conversation {
  id: string;
  external_user_id: string;
  ai_enabled: boolean;
  is_personal: boolean;
  platform: string;
}

interface Message {
  id: string;
  direction: 'inbound' | 'outbound';
  sender: 'contact' | 'ai' | 'human';
  body: string;
  sent_at: string;
}

interface ContextRow {
  category: string;
  label: string;
  content: string;
}

// Client-side timeout on OpenAI calls. The SDK default is 600s (10 min)
// which is nowhere near what we want for a webhook-driven reply:
//   - gpt-4o-mini with max_tokens:300 normally returns in a few
//     seconds (typical: 1-3s).
//   - If OpenAI is having a bad day and a call actually takes 30s+,
//     that used to blow Meta's 20s webhook SLA (fixed in _ig-webhook.ts
//     by moving processInboundMessage to waitUntil, so this is now
//     defense-in-depth rather than load-bearing).
//   - Beyond that, an unbounded call ties up the serverless function
//     for the entire maxDuration:60 window, wasting execution budget
//     and delaying any other work.
// 15s is well above the p99 for our request shape but cleanly cuts
// off pathological hangs. On timeout the SDK throws AbortError which
// bubbles through processInboundMessage's try/catch to
// action:'error-generation-failed' with reason:'…timeout…'.
const OPENAI_CLIENT_TIMEOUT_MS = 15_000;

let cachedClient: OpenAI | null = null;
function getOpenAI(): OpenAI {
  if (cachedClient) return cachedClient;
  const key = process.env.OPENAI_API_KEY;
  if (!key) throw new Error('OPENAI_API_KEY env var missing');
  cachedClient = new OpenAI({ apiKey: key, timeout: OPENAI_CLIENT_TIMEOUT_MS });
  return cachedClient;
}

/**
 * Main entry, call after persisting an inbound message. Handles
 * everything from guardrail checks to sending the outbound reply.
 * Never throws; returns a structured result the caller can log.
 */
export async function processInboundMessage(args: {
  conversationId: string;
  inboundMessageId: string;
  inboundSentAt: string;
}): Promise<ReplyResult> {
  try {
    const sql = getDb();

    // ── 1. Global kill switch ────────────────────────────────
    const stateRows = (await sql`
      SELECT value FROM system_state WHERE key = 'messaging_ai_state' LIMIT 1
    `) as Array<{ value: string | null }>;
    if (stateRows[0]?.value === 'off') {
      return { action: 'skipped-global-kill', reason: 'messaging_ai_state=off' };
    }

    // ── 2. Load conversation + per-convo toggle check ────────
    const convoRows = (await sql`
      SELECT id, external_user_id, ai_enabled, is_personal, platform
      FROM conversations
      WHERE id = ${args.conversationId}
      LIMIT 1
    `) as Array<Conversation>;
    const convo = convoRows[0];
    if (!convo) {
      return { action: 'error-generation-failed', reason: 'conversation not found' };
    }
    // Personal threads (friends & family) are checked BEFORE ai_enabled, and
    // separately from it, on purpose. ai_enabled is a soft toggle with several
    // writers, the escalation path, the summary classifier, Vero's own switch
    // any of which can flip it back on. is_personal has exactly one writer
    // (_messages-mark-personal.ts), so it is the durable statement that this
    // thread is not work. Auto-replying to Vero's sister as if she were a
    // prospective client is the failure this prevents.
    if (convo.is_personal) {
      return { action: 'skipped-personal', reason: 'is_personal=true' };
    }

    // Never write to a scammer: an answer tells them someone is reading. On
    // 2026-10-01 the Assistant drafted one a friendly follow-up and it went out.
    const suspicion = await conversationSuspicion(sql, convo.id);
    if (suspicion) {
      return { action: 'skipped-suspicious', reason: suspicion };
    }

    if (!convo.ai_enabled) {
      return { action: 'skipped-convo-disabled', reason: 'ai_enabled=false' };
    }

    // ── 3. Dedup: did we already reply to this inbound? ──────
    // Both this gate and the rate limit below exist to stop us SENDING a
    // second message on top of one we just sent. On a draft-only channel
    // we never send, the AI writes, Vero decides, so neither applies,
    // and applying them silently costs her the feature.
    //
    // That is exactly what happened with contact-form leads: the
    // templated auto-reply lands as an outbound immediately, so every
    // form submission looked "already replied to" and no draft was ever
    // written for the most qualified leads the business gets.
    //
    // Stacked drafts are prevented separately (step 10b), so relaxing
    // these cannot produce a pile of suggestions.
    const autoSendsOnThisChannel = convo.platform === 'instagram';

    // status <> 'draft' matters: an unsent draft is not a reply. Without
    // it, one draft Vero hasn't actioned would permanently convince the
    // engine this conversation is handled.
    const laterOutbound = autoSendsOnThisChannel ? (await sql`
      SELECT id FROM messages
      WHERE conversation_id = ${args.conversationId}
        AND direction = 'outbound'
        AND status <> 'draft'
        AND sent_at > ${args.inboundSentAt}
      LIMIT 1
    `) as Array<{ id: string }> : [];
    if (laterOutbound.length > 0) {
      return { action: 'skipped-already-replied', reason: 'outbound exists after inbound' };
    }

    // ── 4. Rate limit: any outbound within the last N seconds? ──
    // Compute the cutoff timestamp in JS rather than using a Postgres
    // INTERVAL literal, the sql-tag driver treats every ${} as a
    // parameterized bind, but $N placeholders inside quoted strings
    // like 'INTERVAL "$2 seconds"' are just literal text to Postgres,
    // so the driver ends up binding more params than the query
    // recognizes. Passing an ISO timestamp as a plain parameter
    // sidesteps the whole problem.
    const rateLimitCutoff = new Date(Date.now() - MIN_GAP_MS_BETWEEN_AI).toISOString();
    const rateRows = autoSendsOnThisChannel ? (await sql`
      SELECT id, sent_at FROM messages
      WHERE conversation_id = ${args.conversationId}
        AND direction = 'outbound'
        AND status <> 'draft'
        AND sent_at > ${rateLimitCutoff}
      LIMIT 1
    `) as Array<{ id: string; sent_at: string }> : [];
    if (rateRows.length > 0) {
      return { action: 'skipped-rate-limit', reason: 'outbound within rate-limit window' };
    }

    // ── 5. Load full conversation history for the AI + guardrails ──
    const historyRows = (await sql`
      SELECT id, direction, sender, body, sent_at
      FROM messages
      WHERE conversation_id = ${args.conversationId}
      ORDER BY sent_at DESC
      LIMIT ${HISTORY_CONTEXT_MESSAGES}
    `) as Array<Message>;
    // Query returned newest-first for LIMIT purposes; feed AI oldest-first.
    const history = [...historyRows].reverse();
    const inboundMessages = history.filter((m) => m.direction === 'inbound');
    const outboundAiMessages = history.filter(
      (m) => m.direction === 'outbound' && m.sender === 'ai',
    );
    const latestInbound = [...inboundMessages].reverse()[0];
    const latestInboundBody = latestInbound?.body ?? '';

    // ── 6. Truly-empty message filter ────────────────────────
    // Skip AI reply ONLY if there's genuinely nothing to respond to
    // (pure emojis, punctuation, or a single-character message).
    // Loosened from the previous "casual/greeting" filter after
    // feedback: a "hey" alone might be a real client with a shy
    // opener, and we shouldn't ghost them. The AI's system prompt
    // is now conservative enough that a "hi! anything I can help
    // with?" reply is fine for both real inquiries and Vero's
    // friends (friends realize they're talking to a bot and move
    // on; clients engage further).
    if (isEmptyOrEmojiOnly(latestInboundBody)) {
      return {
        action: 'skipped-casual-message',
        reason: 'message has no substantive content',
      };
    }

    // ── 7. Agency / solicitation spam filter ─────────────────
    // Silent skip, don't reply, don't send a bridge, don't confirm
    // the account is live. Also flip ai_enabled off so a follow-up
    // pitch doesn't burn another API call. Vero can regen the
    // summary in the inbox to see the classification, and if she
    // decides it's actually legit she can toggle AI back on and
    // reply manually.
    if (matchesSpamSolicitation(latestInboundBody)) {
      await sql`
        UPDATE conversations
        SET ai_enabled = FALSE, updated_at = NOW()
        WHERE id = ${convo.id}
      `;
      return {
        action: 'skipped-spam-solicitation',
        reason: 'agency / solicitation pattern matched, silent skip',
      };
    }

    // ── 7.5. Cross-invocation race guard ─────────────────────
    //
    // Claim exclusive right to reply in THIS CONVERSATION. If Meta
    // shipped two POSTs milliseconds apart to two different Vercel
    // lambdas (routine, happens whenever a customer types quickly,
    // not just on retries), both lambdas will have passed the dedup
    // + rate-limit gates above concurrently. The PRIMARY KEY on
    // ai_reply_intents.conversation_id makes this INSERT atomic:
    // one lambda per conversation wins and proceeds; the other gets
    // zero rows back and short-circuits without touching OpenAI or
    // the IG API.
    //
    // See db/migrations/015-ai-reply-intents.sql for the full
    // rationale. The within-invocation version of this race is
    // handled by the sequential-for-await loop in _ig-webhook.ts;
    // this is the cross-invocation counterpart.
    //
    // Why conversation_id and not inbound_message_id: the race is
    // about "don't send two replies to the same customer in a tiny
    // window." Two different mids in the same conversation processed
    // by two lambdas would each claim their own row if we keyed on
    // inbound_message_id, both would proceed and both would send.
    // Conversation-scoped claim is the right lock granularity.
    //
    // Placed AFTER the silent-skip filters (empty/emoji + spam
    // solicitation) so we don't burn claim rows on messages we'd
    // never reply to anyway, and BEFORE any code path that sends
    // (bridges + main AI reply below).
    // Track whether we actually acquired the claim. Stays false in
    // the fail-open path below (missing table); the finally then
    // knows to skip the release DELETE, which would ALSO fail with
    // the same 42P01 and drown the real return in cleanup noise.
    let claimAcquired = false;
    try {
      const claim = (await sql`
        INSERT INTO ai_reply_intents (conversation_id)
        VALUES (${convo.id})
        ON CONFLICT DO NOTHING
        RETURNING conversation_id
      `) as Array<{ conversation_id: string }>;

      if (claim.length === 0) {
        return {
          action: 'skipped-concurrent-run',
          reason: 'another lambda is currently replying in this conversation',
        };
      }
      claimAcquired = true;
    } catch (claimErr) {
      // Defensive fail-open on missing table (42P01). If someone
      // deployed the code before running migration 015, we don't
      // want every single AI reply to silently die with
      // 'error-generation-failed', that would look identical to
      // an OpenAI outage from the outside. Fall back to pre-015
      // behavior (works but the cross-invocation race is possible)
      // and emit a loud warning that names the exact remediation.
      //
      // Any OTHER error here is unexpected, re-throw so the outer
      // catch handles it as a real pipeline error.
      const msg = claimErr instanceof Error ? claimErr.message : String(claimErr);
      const isMissingTable =
        msg.includes('ai_reply_intents') &&
        (msg.includes('does not exist') || msg.includes('42P01'));
      if (!isMissingTable) throw claimErr;
      console.warn(
        '[ai-reply] ai_reply_intents table missing, falling back to pre-015 ' +
          'behavior. Cross-invocation double-reply race is possible until ' +
          'db/migrations/015-ai-reply-intents.sql is applied to prod Neon. ' +
          `Underlying error: ${msg}`,
      );
      // claimAcquired stays false; the finally block will skip the DELETE
      // (which would fail with the same 42P01 and add nothing useful).
    }

    // Below this point we ALWAYS release the claim in the finally
    // block if we acquired it, success OR failure. The claim's
    // purpose is pure serialization: once we're done, the next
    // legitimate reply to this conversation should be free to
    // proceed. Keeping the claim on success would block ALL future
    // AI replies to this convo forever. Any subsequent inbound
    // during our flight already hit skipped-concurrent-run above;
    // any inbound arriving AFTER we release will pass the claim
    // gate but get caught by the existing dedup ("outbound after
    // this inbound?") or the 60s rate-limit gate, because our
    // outbound is now in the DB.
    try {
      // ── 7b. Don't stack drafts ────────────────────────────────
      //
      // This used to live at 10b, BELOW the three sendBridgeAndEscalate calls
      // in steps 8, 9 and 10. The bridge writes its own draft and never
      // consulted the guard, so a conversation already holding a draft grew a
      // second one the moment a later message tripped booking, spam or wrap-up.
      // That is how two drafts ended up on the same thread, and with the reader
      // and the writer disagreeing about which one was "the" draft, refining a
      // reply looked like it did nothing.
      //
      // Skipping is deliberately the whole behaviour here. The tempting
      // alternative, having a new draft REPLACE the pending one, would throw
      // away a draft Vero had just refined with the assistant the moment an
      // unrelated marketing blast arrived, and nothing in the UI would ever
      // show that it had existed.
      const pendingDraft = (await sql`
        SELECT id FROM messages
        WHERE conversation_id = ${convo.id} AND status = 'draft'
        LIMIT 1
      `) as Array<{ id: string }>;
      if (pendingDraft.length > 0) {
        return {
          action: 'skipped-draft-pending',
          reason: 'an unsent AI draft is already waiting on this conversation',
        };
      }

      // ── 8. Booking COMMITMENT → bridge + disable ──────────────
      //
      // Narrowed hard. This used to also fire on any date mention and
      // any request for a suggestion, on top of a keyword list that
      // included 'price', 'cost', 'available' and 'package'. Between
      // them, almost every real opening message got the canned deferral
      // instead of an answer, and the bridge switches the AI off, so
      // one false positive killed the thread permanently.
      //
      // Now only actual transaction intent (deposit, contract, invoice,
      // "I want to book") defers, because that is where Vero genuinely
      // has to take over. Pricing questions, date mentions and requests
      // for ideas all continue to the model, which has the knowledge
      // base and clear rules about what it may and may not commit to.
      if (matchesBookingIntent(latestInboundBody)) {
        return await sendBridgeAndEscalate(
          sql,
          convo,
          'booking_bridge',
          'sent-booking-bridge',
          'booking commitment detected',
        );
      }

      // ── 9. Spam / repeat detection: last 3 inbounds very similar ──
      if (looksLikeSpam(inboundMessages)) {
        return await sendBridgeAndEscalate(
          sql,
          convo,
          'booking_bridge',
          'sent-spam-bridge',
          'inbound messages look repetitive',
        );
      }

      // ── 10. Wrap-up trigger: too many AI replies already ─────
      if (outboundAiMessages.length >= MAX_AI_MSGS_PER_CONVO) {
        return await sendBridgeAndEscalate(
          sql,
          convo,
          'escalation_wrap_up',
          'sent-wrap-up',
          `hit MAX_AI_MSGS (${MAX_AI_MSGS_PER_CONVO})`,
        );
      }

      // (The anti-stack guard now runs at 7b, above the bridge calls.)

      // ── 10c. Is this business at all? ────────────────────────
      // See classifyInboundRelevance. Only personal and spam stay silent;
      // anything ambiguous still gets answered. The thread and its summary
      // stay fully visible either way, nothing is hidden, we just don't
      // send a stranger's friend a brush-off about photography.
      const relevance = await classifyInboundRelevance(history);
      if (relevance === 'personal' || relevance === 'spam') {
        return {
          action: 'skipped-not-business',
          reason: `classified ${relevance} at inbound, no reply sent`,
        };
      }

      // ── 11. Load ai_context for the system prompt ─────────────
      //
      // EXCLUDES source='system'. Those rows document how the admin
      // panel works, they exist so Veronika can ask the in-panel
      // assistant "how do I give a client gallery access?". They are
      // not facts about the photography business, and a customer
      // asking about wedding coverage must never be told how to use
      // the Journal panel. See migration 018.
      const contextRows = (await sql`
        SELECT category, label, content
        FROM ai_context
        WHERE active = TRUE AND source <> 'system'
        ORDER BY category, sort_order
      `) as Array<ContextRow>;

      // ── 12. Generate reply ───────────────────────────────────
      // This path used to pass no system context at all, so an automatic
      // reply knew LESS about the customer than an on-demand draft of the
      // same thread: no portal state, and no summary of anything older than
      // the last HISTORY_CONTEXT_MESSAGES messages. On Instagram that reply
      // auto-sends unreviewed, which made it the worst place to be missing
      // them. Both are best-effort and return null rather than throwing.
      const [inboundPortalContext, inboundSummaryContext] = await Promise.all([
        portalContextBlock(sql, convo.id),
        conversationSummaryBlock(sql, convo.id),
      ]);
      const inboundExtraContext =
        [inboundPortalContext, inboundSummaryContext].filter(Boolean).join('\n\n') || null;

      let replyText: string;
      try {
        replyText = await generateReply({
          contextRows,
          history,
          aiMessageCount: outboundAiMessages.length,
          mentionsDate: matchesDateIntent(latestInboundBody),
          reviewedBeforeSending: !autoSendsOnThisChannel,
          extraSystemContext: inboundExtraContext,
        });
      } catch (err) {
        // Wrong twice: say nothing wrong, hand the thread to Vero with the
        // polite wrap-up instead, and switch the bot off for it.
        if (err instanceof BlockedReplyError) {
          console.error('[ai-reply] reply blocked twice, handing over to Vero:', err.message);
          return await sendBridgeAndEscalate(sql, convo, 'escalation_wrap_up', 'escalated-blocked-reply', err.message);
        }
        console.error('[ai-reply] generation failed:', err);
        return {
          action: 'error-generation-failed',
          reason: err instanceof Error ? err.message : 'unknown',
        };
      }
      if (!replyText.trim()) {
        return { action: 'error-generation-failed', reason: 'empty reply' };
      }
      replyText = stripSubjectHeader(replyText);

      // ── 13. Deliver, or draft ────────────────────────────────
      //
      // Instagram sends automatically. Email does NOT, it drafts and
      // waits for Vero.
      //
      // Not timidity: email is the channel real bookings arrive on, the
      // message is permanent and forwardable, and it goes out under
      // Vero's own name from her own address. One human glance before
      // that leaves is worth the friction. She sees the draft waiting in
      // the composer, edits if she wants, and sends. See migration 019.
      if (convo.platform !== 'instagram') {
        await sql`
          INSERT INTO messages (
            conversation_id, direction, sender, channel, body,
            sent_at, ai_model, status
          )
          VALUES (
            ${convo.id}, 'outbound', 'ai', ${convo.platform}, ${replyText},
            NOW(), ${OPENAI_MODEL}, 'draft'
          )
        `;
        console.log(`[ai-reply] drafted reply for ${convo.platform} conversation ${convo.id}`);
        return { action: 'drafted-ai-reply', outboundBody: replyText };
      }

      const sendResult = await sendIgTextMessage({
        recipientIgsid: convo.external_user_id,
        text: replyText,
      });
      if (!sendResult.ok) {
        return {
          action: 'error-send-failed',
          reason: sendResult.error ?? `HTTP ${sendResult.statusCode}`,
        };
      }

      // ── 14. Persist outbound row ─────────────────────────────
      await sql`
        INSERT INTO messages (
          conversation_id, direction, sender, channel, body,
          external_message_id, sent_at, ai_model
        )
        VALUES (
          ${convo.id}, 'outbound', 'ai', 'instagram', ${replyText},
          ${sendResult.externalMessageId ?? null}, NOW(), ${OPENAI_MODEL}
        )
        ON CONFLICT (external_message_id) DO NOTHING
      `;

      return { action: 'sent-ai-reply', outboundBody: replyText };
    } finally {
      // Only release if we actually acquired the claim (the fail-
      // open path above leaves claimAcquired=false, in which case
      // the DELETE would also throw 42P01 and just add noise).
      // Swallow any DELETE failure, we don't want a cleanup error
      // to mask the real return value we're about to hand back.
      // Worst case a stuck claim row lingers; the next inbound in
      // this conversation will be blocked until it's cleared
      // manually, via a conversation reset (which clears the claim
      // in _messages-reset.ts), or via the ON DELETE CASCADE if
      // the conversation itself is deleted. If we start seeing
      // stuck claims in the wild, add a periodic sweep of
      // ai_reply_intents where claimed_at < NOW() - INTERVAL '5 minutes'.
      if (claimAcquired) {
        try {
          await sql`
            DELETE FROM ai_reply_intents
            WHERE conversation_id = ${convo.id}
          `;
        } catch (releaseErr) {
          console.error(
            '[ai-reply] failed to release ai_reply_intents claim:',
            releaseErr,
          );
        }
      }
    }
  } catch (err) {
    console.error('[ai-reply] pipeline error:', err);
    return {
      action: 'error-generation-failed',
      reason: err instanceof Error ? err.message : 'unknown',
    };
  }
}

/**
 * Generate a draft because Vero asked for one, skipping the guardrails.
 *
 * The pipeline above deliberately goes quiet in several situations: the
 * booking bridge disables the AI the moment real money or contract talk
 * starts, personal threads are skipped, and a thread that hit its reply cap
 * stays silent. Those are the right defaults for UNPROMPTED drafting, and
 * they are also exactly the moments Vero most wants help writing a reply,
 * because what remains is the high-stakes part of the conversation.
 *
 * An explicit request changes the calculus completely. Every guardrail
 * exists to stop the AI acting on its own; none of them exists to stop Vero.
 * So this checks only two things: the conversation exists, and no draft is
 * already pending (same anti-stack rule as the pipeline, same reason).
 *
 * The result is ALWAYS a draft, Instagram included. The pipeline auto-sends
 * on IG because nobody is at the keyboard when a webhook fires; here somebody
 * demonstrably is, and she reviews it in the composer like any other draft.
 */
/**
 * What the system knows about this customer's portal that the thread does
 * not say.
 *
 * The draft generator reads messages, and "a portal was just created and the
 * invite email went out" is not a message, it lives in client_portals. So a
 * post-creation follow-up ("just sent your portal link, check your inbox")
 * was impossible to draft: the model literally could not know it happened.
 * This block injects that state, and spells out the one detail everyone gets
 * wrong: the contract is signed INSIDE the portal after account setup, so a
 * draft must never call it an attachment.
 *
 * Best-effort by design: returns null on any failure (including a database
 * that predates migration 030), because a draft without portal context is
 * useful and a draft that failed to generate is not.
 */
export async function portalContextBlock(
  sql: ReturnType<typeof getDb>,
  conversationId: string,
): Promise<string | null> {
  try {
    /**
     * EVERY booking on the client's account (2026-10-26), each with where its
     * contract and money stand. This used to be the one booking the thread
     * was linked to, with no payment state at all, so for a couple with an
     * engagement and a wedding the assistant saw only the wedding, "contract
     * pending", and chased them for an engagement contract and deposit they
     * had already signed and paid. An account is every full booking on the
     * client's email (api/portal/_account.ts); the thread's own booking is
     * included even when it is gallery-only.
     */
    const head = (await sql`
      SELECT c.platform, c.external_user_id, c.linked_client_portal_id, p.client_email
      FROM conversations c
      LEFT JOIN client_portals p ON p.id = c.linked_client_portal_id
      WHERE c.id = ${conversationId}
      LIMIT 1
    `) as Array<{ platform: string; external_user_id: string; linked_client_portal_id: string | null; client_email: string | null }>;
    if (head.length === 0) return null;
    const email = (head[0].client_email ?? (head[0].platform === 'email' ? head[0].external_user_id : '') ?? '').trim().toLowerCase();
    const linkedId = head[0].linked_client_portal_id;
    if (!linkedId && !email) return null;
    const rows = (await sql`
      SELECT p.id, p.mode, p.client_email, p.contract_status, p.contract_signed_at,
             (p.client_password_hash IS NOT NULL) AS account_active,
             (p.setup_token IS NOT NULL) AS invite_pending,
             p.invite_sent_at, p.client_display_name, p.session_type, p.contract_template_key,
             p.event_date::text AS event_day,
             p.contract_total_amount::float8 AS total, p.contract_retainer_amount::float8 AS retainer,
             p.paid_to_date::float8 AS paid, p.sales_tax, p.complimentary, p.gallery_delivered_at,
             p.contract_variables->>'balance_due_window' AS balance_window,
             (SELECT COALESCE(SUM(pc.amount), 0) FROM portal_charges pc WHERE pc.client_portal_id = p.id)::float8 AS charges
      FROM client_portals p
      WHERE p.id = ${linkedId}
         OR (${email} <> '' AND p.mode = 'full' AND LOWER(p.client_email) = ${email})
      ORDER BY p.event_date ASC NULLS LAST, p.created_at ASC
    `) as Array<{
      id: string;
      mode: string;
      client_email: string | null;
      contract_status: string;
      contract_signed_at: string | null;
      account_active: boolean;
      invite_pending: boolean;
      invite_sent_at: string | null;
      client_display_name: string | null;
      session_type: string | null;
      contract_template_key: string | null;
      event_day: string | null;
      total: number | null;
      retainer: number | null;
      paid: number | null;
      sales_tax: string | null;
      complimentary: boolean | null;
      gallery_delivered_at: string | null;
      balance_window: string | null;
      charges: number | null;
    }>;
    if (rows.length === 0) return null;

    const money = (n: number) => `$${(Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
    const day = (iso: string | null) => (iso ? new Date(iso).toISOString().slice(0, 10) : null);
    const lines = [
      'BOOKINGS ON FILE FOR THIS CLIENT (from the system: this is the truth about what is signed and paid, even where the thread is out of date):',
    ];
    const full = rows.filter((r) => r.mode === 'full');
    if (full.length) {
      const anyActive = full.some((r) => r.account_active);
      const pending = full.find((r) => r.invite_pending);
      lines.push(
        anyActive
          ? '- Client portal: set up, they can sign in.'
          : `- Client portal: NOT set up yet; the invite email went to ${full[0].client_email ?? 'them'}${pending?.invite_sent_at ? ` on ${day(pending.invite_sent_at)}` : ''} and may be in spam.`,
      );
    }
    for (const r of rows) {
      const kind = (r.contract_template_key ?? r.session_type ?? 'session').replace(/[-_]+/g, ' ');
      const here = r.id === linkedId && rows.length > 1 ? ' (the booking this thread is linked to)' : '';
      const parts: string[] = [];
      if (r.mode !== 'full') {
        parts.push('gallery-only booking, no contract');
      } else {
        parts.push(r.contract_status === 'signed' ? `contract SIGNED${r.contract_signed_at ? ` on ${day(r.contract_signed_at)}` : ''}` : 'contract NOT SIGNED yet');
      }
      if (r.complimentary) {
        parts.push('free booking, nothing to pay');
      } else if (r.total !== null) {
        const paid = r.paid ?? 0;
        const owed = bookingOwedTotal(r.total, r.charges ?? 0, salesTaxModeOf(r.sales_tax)) ?? r.total;
        if (r.retainer && r.retainer > 0) parts.push(`retainer ${money(r.retainer)} ${paid >= r.retainer ? 'PAID' : 'NOT PAID yet'}`);
        parts.push(`total ${money(owed)}${owed !== r.total ? ' with tax' : ''}`);
        parts.push(`paid ${money(paid)}`);
        const left = Math.round((owed - paid) * 100) / 100;
        parts.push(left > 0 ? `balance ${money(left)} still due${r.balance_window ? ` (due within ${r.balance_window.toLowerCase()} after the session)` : ''}` : 'PAID IN FULL');
      }
      parts.push(r.gallery_delivered_at ? 'photos delivered' : 'photos not delivered yet');
      lines.push(`- ${kind.charAt(0).toUpperCase()}${kind.slice(1)}${r.event_day ? ` on ${r.event_day.slice(0, 10)}` : ''}${here}: ${parts.join('; ')}.`);
    }
    lines.push(
      'Before writing anything about a contract or a payment, go by this list, booking by booking. Never ask for a contract marked SIGNED or a payment marked PAID.',
    );
    if (rows.length > 1) {
      lines.push('This client has more than one booking: always say which one you mean (for example "the wedding contract"), and never chase one that is already done.');
    }
    lines.push(
      'The contract is reviewed and signed INSIDE the client portal (vero.photography/portal), after account setup. It is never an email attachment, do not imply one.',
    );
    return lines.join('\n');
  } catch (err) {
    console.error('[ai-reply] portal context lookup failed (non-fatal):', err);
    return null;
  }
}

/**
 * Everything the thread established BEFORE the last few messages.
 *
 * WHY THIS EXISTS
 * The reply engine reads the last HISTORY_CONTEXT_MESSAGES messages and
 * nothing else. On a real sales thread that is nowhere near the whole
 * conversation, so a draft would cheerfully ask a customer for their guest
 * count, their hours and their date in message twenty, having been told all
 * three in message four. Vero reported exactly this: asked to see what was
 * still outstanding before a contract, the draft asked the CLIENT to supply
 * details that were already settled earlier in the same thread.
 *
 * Meanwhile the summariser in api/admin/_messages-summary.ts had already
 * extracted all of it, into conversations.summary_json, where the reply path
 * read it precisely never. The data existed and was not plugged in.
 *
 * So this block injects the summary as SYSTEM knowledge: what they are
 * asking, what is already established, what is genuinely still missing, and
 * the structured booking fields behind it. The critical half is the
 * established list, because a draft that re-asks a settled question reads as
 * though nobody has been paying attention, which is worse than no reply.
 *
 * Best-effort, like portalContextBlock: returns null on any failure, on a
 * database that predates migration 010, and on threads never summarised.
 * A draft with a narrow window is useful; a draft that failed is not.
 */
export async function conversationSummaryBlock(
  sql: ReturnType<typeof getDb>,
  conversationId: string,
): Promise<string | null> {
  try {
    const rows = (await sql`
      SELECT c.summary_json,
             c.summary_message_id,
             (SELECT m.id::text FROM messages m
               WHERE m.conversation_id = c.id AND m.status <> 'draft'
               ORDER BY m.sent_at DESC LIMIT 1) AS newest_message_id
      FROM conversations c
      WHERE c.id = ${conversationId}
      LIMIT 1
    `) as Array<{
      summary_json: unknown;
      summary_message_id: string | null;
      newest_message_id: string | null;
    }>;
    if (rows.length === 0 || !rows[0].summary_json) return null;

    /**
     * Is this summary current?
     *
     * The summariser only runs when someone opens the Summary tab, so on a
     * live inbox a good third of cached summaries predate the newest messages.
     * Saying "trust the messages if they disagree" unconditionally was a
     * guess dressed as a caveat; the row records exactly which message it was
     * generated against, so this can simply be true.
     */
    const stale =
      rows[0].newest_message_id !== null &&
      rows[0].summary_message_id !== rows[0].newest_message_id;

    const raw = rows[0].summary_json;
    const s = (typeof raw === 'string' ? JSON.parse(raw) : raw) as {
      en?: { asking?: string; gathered?: string[]; missing?: string[]; decide?: string[]; nextStep?: string };
      booking?: Record<string, unknown>;
      // Rows written before the bilingual migration carry these flat.
      asking?: string;
      gathered?: string[];
      missing?: string[];
      nextStep?: string;
    };

    // New rows keep everything under `en`; old ones are flat. Falling back
    // rather than ignoring means a thread summarised a year ago still helps.
    const view = {
      asking: s.en?.asking ?? s.asking ?? null,
      gathered: s.en?.gathered ?? s.gathered ?? [],
      missing: s.en?.missing ?? s.missing ?? [],
      decide: s.en?.decide ?? [],
      nextStep: s.en?.nextStep ?? s.nextStep ?? null,
    };

    /**
     * The structured contract fields, which are the ones that actually get
     * re-asked. Labels are phrased as statements so the model reads them as
     * settled rather than as a form to fill in.
     */
    const FIELD_LABELS: Array<[string, string]> = [
      ['session_type', 'Type of shoot'],
      ['event_date', 'Event date'],
      ['event_time', 'Start time'],
      ['event_location', 'Location'],
      ['client_full_name', 'Client name'],
      ['partner_full_name', "Partner's name"],
      ['client_email', 'Email'],
      ['total_amount', 'Agreed total'],
      ['retainer_amount', 'Retainer'],
      ['due_date', 'Due date'],
      ['wedding_date', 'Wedding date'],
      ['session_scope', 'What is being photographed'],
    ];
    const booking = s.booking ?? {};
    const known = FIELD_LABELS.filter(([k]) => booking[k]).map(
      ([k, label]) => `- ${label}: ${String(booking[k])}`,
    );

    // Duration is the one field stored as a list of statements rather than a
    // value, because threads renegotiate hours and picking between them is
    // done in code, not by a prompt. Surface them all rather than guessing.
    const durations = Array.isArray(booking.session_durations)
      ? (booking.session_durations as Array<{ text?: string; speaker?: string }>)
          .map((d) => (d?.text ? `- Coverage length discussed: "${d.text}"${d.speaker ? ` (${d.speaker})` : ''}` : null))
          .filter(Boolean as unknown as (v: string | null) => v is string)
      : [];

    // A second shoot booked in the same thread (an engagement and the
    // wedding). Its facts are as settled as the first one's, so they are
    // listed the same way, under the shoot they belong to.
    const sessionKeys = new Set(['session_type', 'event_date', 'event_time', 'event_location', 'total_amount', 'retainer_amount', 'due_date', 'wedding_date', 'session_scope']);
    const more = Array.isArray(booking.more_sessions) ? (booking.more_sessions as Array<Record<string, unknown>>) : [];
    more.forEach((session, i) => {
      const facts = FIELD_LABELS.filter(([k]) => sessionKeys.has(k) && session?.[k]).map(
        ([k, label]) => `  - ${label}: ${String(session[k])}`,
      );
      if (facts.length) known.push(`- Another shoot booked in this thread (${i + 2}):`, ...facts);
    });

    const lines: string[] = [
      'THREAD SUMMARY (system-generated from the FULL conversation, including messages older than the ones shown below).',
      'The message history you are given is only the most recent stretch of this thread. Everything in this block was established earlier and is still true.',
    ];

    if (view.asking) lines.push('', `What they are asking about: ${view.asking}`);

    if (known.length || durations.length) {
      lines.push(
        '',
        'ALREADY ESTABLISHED. Treat every line here as settled and known. Do NOT ask the customer for any of it again, and do not ask them to "confirm" it unless they themselves have just changed it:',
        ...known,
        ...durations,
      );
    }

    if (view.gathered.length) {
      lines.push('', 'Also already covered in this thread:', ...view.gathered.map((g) => `- ${g}`));
    }

    if (view.missing.length) {
      lines.push(
        '',
        'GENUINELY STILL MISSING from the customer. These, and only these, are things it is reasonable to ask them for:',
        ...view.missing.map((m) => `- ${m}`),
      );
    }

    if (view.decide.length) {
      lines.push(
        '',
        'Outstanding, but for VERO to decide, not the customer. Never ask the customer for these, and never invent them:',
        ...view.decide.map((d) => `- ${d}`),
      );
    }

    if (view.nextStep) lines.push('', `Suggested next step: ${view.nextStep}`);

    // A summary generated before the newest message is still worth having,
    // but the model should trust the raw history over it where they collide.
    lines.push(
      '',
      stale
        ? 'THIS SUMMARY IS OUT OF DATE. Messages have arrived since it was written, and they are in the history below. Read those first: where they disagree with anything above, they are newer and they win, and anything they settle is no longer missing however this block describes it.'
        : 'This summary is current as of the newest message in the thread. Where the messages below add detail, they win.',
    );

    return lines.join('\n');
  } catch (err) {
    console.warn('[ai-reply] summary block unavailable:', err);
    return null;
  }
}

/**
 * A quiet thread asks for a different kind of message. Exported so the rules
 * can be checked without a model (scripts and tests), and kept free of I/O.
 *
 *   quiet       the last word was OURS, a week or more ago. The short, warm
 *               nudge that revives an inquiry stalled at "I'll talk to my
 *               fiance": brief, specific enough to prove Vero remembers them,
 *               free of pressure.
 *   unanswered  the last word was THEIRS, two weeks or more ago, and nothing
 *               in this inbox answers it. A follow-up, not a fresh reply. It
 *               must never say Vero did not reply: before 2026-08-20 replies
 *               went out from her own email and are not recorded here, so a
 *               thread can look unanswered and not be.
 *
 * A lead whose date has passed gets no follow-up at all: asking "are you still
 * looking?" about a wedding that already happened is worse than silence. The
 * note tells the model the date is gone so it does not offer to hold it.
 */
export function followUpContextFor(input: {
  lastDirection: string;
  lastSentAt: string | Date;
  /** YYYY-MM-DD, when the thread or the contact form names one. */
  leadDate: string | null;
  now: Date;
}): string | null {
  const days = Math.floor((input.now.getTime() - new Date(input.lastSentAt).getTime()) / 86_400_000);
  const today = input.now.toISOString().slice(0, 10);
  if (input.leadDate && input.leadDate < today) {
    return `DATE PASSED: the date this customer asked about (${input.leadDate}) has already gone. Do not ask whether they are still looking, and do not offer to hold or check that date.`;
  }
  const dated = input.leadDate ? ` Their date is ${input.leadDate}.` : '';
  if (input.lastDirection === 'outbound' && days >= 7) {
    return [
      `FOLLOW-UP SITUATION: the last message in this thread is ours, sent ${days} days ago, and the customer has not replied since.${dated}`,
      'Write a short follow-up (2-4 sentences), not an answer to a question: nobody asked one.',
      'Reference one or two concrete specifics from the thread (their date, venue, the thing they were deciding on) so they can tell Vero remembers them personally.',
      'Zero pressure: no deadlines, no discounts invented for urgency, no guilt. One warm open door: happy to answer anything, or the date is still open ONLY if the thread supports that.',
      'Do not repeat the full pitch or the full pricing. Do not apologize for following up.',
    ].join('\n');
  }
  if (input.lastDirection === 'inbound' && days >= 14) {
    return [
      `FOLLOW-UP SITUATION: the customer's last message is ${days} days old and nothing in this thread answers it.${dated}`,
      'Vero may well have replied by email outside this thread, so never say or imply she did not reply, and do not apologize for silence.',
      'Write a short follow-up (2-4 sentences) as Vero: say she is following up on their inquiry, name one or two specifics they gave (their date, venue, the kind of session), and ask whether they are still looking for a photographer.',
      'If they asked about prices, give only the starting figure in one line, plus 6% Pennsylvania sales tax. Zero pressure: no deadlines, no invented urgency, no guilt.',
    ].join('\n');
  }
  return null;
}

export async function draftOnDemand(
  conversationId: string,
): Promise<{ ok: true; body: string } | { ok: false; error: string }> {
  const sql = getDb();

  const convoRows = (await sql`
    SELECT id, platform FROM conversations WHERE id = ${conversationId} LIMIT 1
  `) as Array<{ id: string; platform: string }>;
  if (convoRows.length === 0) return { ok: false, error: 'Conversation not found' };
  const convo = convoRows[0];

  const pending = (await sql`
    SELECT id FROM messages
    WHERE conversation_id = ${conversationId} AND status = 'draft'
    LIMIT 1
  `) as Array<{ id: string }>;
  if (pending.length > 0) {
    return { ok: false, error: 'A draft is already waiting on this conversation' };
  }

  if (await conversationSuspicion(sql, conversationId)) {
    return {
      ok: false,
      error: 'This conversation looks like a scam, so no reply was written. Do not open its links.',
    };
  }

  const historyRows = (await sql`
    SELECT id, direction, sender, body, sent_at
    FROM messages
    WHERE conversation_id = ${conversationId} AND status <> 'draft'
    ORDER BY sent_at DESC
    LIMIT ${HISTORY_CONTEXT_MESSAGES}
  `) as Array<Message>;
  if (historyRows.length === 0) return { ok: false, error: 'Conversation has no messages' };
  const history = [...historyRows].reverse();
  const aiCount = history.filter((m) => m.direction === 'outbound' && m.sender === 'ai').length;
  const latestInbound = [...history].reverse().find((m) => m.direction === 'inbound');

  const contextRows = (await sql`
    SELECT category, label, content
    FROM ai_context
    WHERE active = TRUE AND source <> 'system'
    ORDER BY category, sort_order
  `) as Array<ContextRow>;

  // Both are best-effort and independent, so fetch them together rather than
  // paying two round trips on a path Vero is sitting and waiting on.
  const [portalContext, summaryContext] = await Promise.all([
    portalContextBlock(sql, conversationId),
    conversationSummaryBlock(sql, conversationId),
  ]);

  const last = history[history.length - 1];
  // The lead's date, from the summary or the contact form, so a follow-up is
  // never written for a date that has already gone.
  let leadDate: string | null = null;
  try {
    const d = (await sql`
      SELECT c.summary_json->'booking'->>'event_date' AS event_date,
             (SELECT s.preferred_date FROM contact_submissions s
               WHERE s.conversation_id = c.id ORDER BY s.created_at DESC LIMIT 1) AS preferred_date
      FROM conversations c WHERE c.id = ${conversationId}
    `) as Array<{ event_date: string | null; preferred_date: string | null }>;
    const iso = (v: string | null | undefined) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    leadDate = iso(d[0]?.event_date) ?? iso(d[0]?.preferred_date);
  } catch {
    /* without it the draft is written as before */
  }
  const followUpContext = followUpContextFor({
    lastDirection: last.direction,
    lastSentAt: last.sent_at,
    leadDate,
    now: new Date(),
  });

  // Summary sits closest to the message history it describes, so the "these
  // are already settled, do not re-ask" instruction is adjacent to the
  // messages that would otherwise look like the whole conversation.
  const extraSystemContext = [portalContext, summaryContext, followUpContext]
    .filter(Boolean)
    .join('\n\n') || null;

  let replyText: string;
  try {
    replyText = await generateReply({
      contextRows,
      history,
      aiMessageCount: aiCount,
      mentionsDate: latestInbound ? matchesDateIntent(latestInbound.body) : false,
      // A draft is read before it leaves, whatever the channel.
      reviewedBeforeSending: true,
      extraSystemContext,
    });
  } catch (err) {
    if (err instanceof BlockedReplyError) {
      console.error('[ai-reply] on-demand draft blocked twice:', err.message);
      return {
        ok: false,
        error: `The draft kept saying something it must not (${err.problems.map((p) => p.what.toLowerCase()).join('; ')}). Write this one yourself, or ask the assistant.`,
      };
    }
    console.error('[ai-reply] on-demand generation failed:', err);
    return { ok: false, error: 'Generation failed' };
  }
  if (!replyText.trim()) return { ok: false, error: 'Generation returned nothing' };
  replyText = stripSubjectHeader(replyText);

  await sql`
    INSERT INTO messages (
      conversation_id, direction, sender, channel, body,
      sent_at, ai_model, status
    )
    VALUES (
      ${conversationId}, 'outbound', 'ai', ${convo.platform}, ${replyText},
      NOW(), ${OPENAI_MODEL}, 'draft'
    )
  `;
  console.log(`[ai-reply] on-demand draft for conversation ${conversationId}`);
  return { ok: true, body: replyText };
}

/**
 * Send a pre-written bridge / handoff message from the ai_context
 * table and flip the conversation's ai_enabled to false so Vero
 * takes over from here. Used for booking intent, spam, and wrap-up.
 */
async function sendBridgeAndEscalate(
  sql: ReturnType<typeof getDb>,
  convo: Conversation,
  contextCategory: 'booking_bridge' | 'escalation_wrap_up',
  action: ReplyResult['action'],
  reason: string,
): Promise<ReplyResult> {
  const bridgeRows = (await sql`
    SELECT content FROM ai_context
    WHERE category = ${contextCategory} AND active = TRUE
    ORDER BY sort_order
    LIMIT 1
  `) as Array<{ content: string }>;
  const bridgeText =
    bridgeRows[0]?.content ??
    // Persona-neutral on purpose: this is the last-resort fallback used only
    // when no bridge row exists, and it must read correctly whether replies are
    // written as Vero or as her assistant.
    'Thanks so much for reaching out! You\'ll have a personal reply shortly.';

  // Off-Instagram channels draft rather than send, exactly like a normal
  // AI reply does, see the dispatch in step 13. A bridge is still a
  // message going out under Vero's name, so it gets the same human step.
  if (convo.platform !== 'instagram') {
    await sql`
      INSERT INTO messages (
        conversation_id, direction, sender, channel, body, sent_at, status
      )
      VALUES (
        ${convo.id}, 'outbound', 'ai', ${convo.platform}, ${bridgeText}, NOW(), 'draft'
      )
    `;
    await sql`
      UPDATE conversations SET ai_enabled = FALSE, updated_at = NOW()
      WHERE id = ${convo.id}
    `;
    console.log(`[ai-reply] drafted bridge (${action}) for ${convo.platform}`);
    return { action, reason, outboundBody: bridgeText };
  }

  const send = await sendIgTextMessage({
    recipientIgsid: convo.external_user_id,
    text: bridgeText,
  });

  if (!send.ok) {
    console.error(`[ai-reply] bridge send failed (${action}): ${send.error}`);
    return { action: 'error-send-failed', reason: send.error };
  }

  // Persist outbound row, then flip ai_enabled to false so this
  // conversation stays quiet until Vero re-engages via admin UI.
  await sql`
    INSERT INTO messages (
      conversation_id, direction, sender, channel, body,
      external_message_id, sent_at
    )
    VALUES (
      ${convo.id}, 'outbound', 'ai', 'instagram', ${bridgeText},
      ${send.externalMessageId ?? null}, NOW()
    )
    ON CONFLICT (external_message_id) DO NOTHING
  `;
  await sql`
    UPDATE conversations
    SET ai_enabled = FALSE, updated_at = NOW()
    WHERE id = ${convo.id}
  `;

  return { action, reason, outboundBody: bridgeText };
}

/**
 * Whole-phrase match that works for Latin AND Cyrillic.
 *
 * `String.includes` was catastrophic here: "fee" matched "feel" and
 * "feel free", "rate" matched "grateful"/"celebrate"/"corporate", "book"
 * matched "Facebook", and Russian "сколько" ("how many") matched
 * "сколько человек". Seven out of eight ordinary opening messages
 * tripped the booking bridge, which sent a canned deferral and switched
 * the AI off for that conversation permanently, half of Vero's threads
 * ended up with ai_enabled=false from false positives alone.
 *
 * JS `\b` is ASCII-only, so it silently fails on Cyrillic. Unicode
 * property escapes with lookaround give a real word boundary for both
 * alphabets.
 */
function containsPhrase(haystack: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(haystack);
}

function matchesBookingIntent(text: string): boolean {
  return BOOKING_INTENT_KEYWORDS.some((kw) => containsPhrase(text, kw));
}

function matchesDateIntent(text: string): boolean {
  return DATE_INTENT_PATTERNS.some((re) => re.test(text));
}


/**
 * Detects agency / solicitation / sales-pitch DMs. Bias toward
 * silence: false positives (a real client whose message vaguely
 * matches a pattern) cost us "AI didn't reply, Vero handles manually
 * as usual", no drama. False negatives cost us a context-deaf reply
 * that embarrasses Vero (see the "your website is outdated…" example
 * that triggered this filter).
 */
function matchesSpamSolicitation(text: string): boolean {
  return SPAM_SOLICITATION_PATTERNS.some((re) => re.test(text));
}

/**
 * A message is "truly empty" if it has no substantive content
 * pure emojis, punctuation only, whitespace, or a single character.
 * We stay silent on these because there's genuinely nothing to
 * respond to, not because we're guessing the sender is a friend.
 * A short "hey" alone will pass this filter, the AI's conservative
 * prompt handles it appropriately with a brief opener.
 */
function isEmptyOrEmojiOnly(text: string): boolean {
  const trimmed = text.trim();
  // Empty / whitespace only
  if (trimmed.length === 0) return true;
  // Single character (probably a typo)
  if (trimmed.length === 1) return true;
  // No letters in any of our supported scripts → pure emoji/punct
  if (!/[a-zA-Zа-яА-ЯёЁ]/.test(trimmed)) return true;
  return false;
}

/**
 * Basic spam detection: if the last 3+ inbound messages are all
 * substantially the same (Jaccard similarity of word sets), it's
 * probably a bot or a frustrated user hitting send repeatedly.
 * Escalate to Vero rather than reply.
 */
function looksLikeSpam(inbound: Message[]): boolean {
  if (inbound.length < 3) return false;
  const recent = inbound.slice(-3);
  const [a, b, c] = recent.map((m) => wordSet(m.body));
  return jaccard(a, b) > 0.7 && jaccard(b, c) > 0.7;
}

function wordSet(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9а-яё\s]/gi, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2),
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let intersection = 0;
  for (const w of a) if (b.has(w)) intersection++;
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

/**
 * Is this message worth replying to at all?
 *
 * WHY THIS EXISTS
 * The pipeline had exactly two relevance filters: a regex list of agency
 * sales pitches, and repeat-message detection. Everything else went straight
 * to generation, and generation is only ever asked to WRITE a reply, so it
 * has no way to decline. A friend messaging "we're doing a bonfire tomorrow
 * at 6 if you want to come" got a polite brush-off explaining that Vero is
 * unavailable for social events. The model understood perfectly well it
 * wasn't business; it just had no option to stay silent.
 *
 * The summary classifier WOULD have caught it, spam-or-unrelated switches AI
 * off, but that runs on demand when Vero opens the thread, which is after
 * the reply has already auto-sent on Instagram.
 *
 * So the judgement moves to inbound, before generation.
 *
 * Deliberately biased toward replying: only 'personal' and 'spam' stay
 * silent. Anything ambiguous, a bare "hey", an unclear one-liner, still
 * gets a reply, because a missed client costs far more than a needless
 * hello, and Vero's own stored guidance says to answer greetings.
 *
 * This does NOT set conversations.is_personal. That flag folds the thread
 * into the Personal section, and auto-hiding someone on one guess is not a
 * call this should make, Vero has a button for it.
 */
// Exported for testing: this gate decides whether a real person gets a reply
// at all, so it needs to be checkable against actual messages.
export async function classifyInboundRelevance(
  history: Message[],
): Promise<'business' | 'personal' | 'spam' | 'unclear'> {
  const recent = history.slice(-6).map((m) => `${m.direction === 'inbound' ? 'THEM' : 'US'}: ${m.body}`);
  try {
    const res = await getOpenAI().chat.completions.create({
      model: OPENAI_MODEL,
      temperature: 0,
      max_tokens: 6,
      messages: [
        {
          role: 'system',
          content: `Veronika is a wedding and portrait photographer. Classify the LAST message from THEM into exactly one word:

business, any photography enquiry, an existing client, a question about her work, pricing, availability, a booking, or anything a paying customer would send.
personal, a friend or acquaintance writing to her as a person: social invitations, catching up, plans, personal chat. Warm and specific to her as a human, not as a business.
spam, sales pitches, agency or SEO outreach, crypto, mass-DM templates, anything soliciting HER.
unclear, you genuinely cannot tell.

Answer with ONE word and nothing else. When torn between business and unclear, answer unclear. When torn between personal and business, answer business.`,
        },
        { role: 'user', content: recent.join('\n') },
      ],
    });
    const word = (res.choices[0]?.message?.content ?? '').trim().toLowerCase();
    if (word.startsWith('business')) return 'business';
    if (word.startsWith('personal')) return 'personal';
    if (word.startsWith('spam')) return 'spam';
    return 'unclear';
  } catch (err) {
    // A classifier that fails must not silence the inbox. Fall back to
    // replying, which is the behaviour that existed before this gate.
    console.warn('[ai-reply] relevance classify failed, replying anyway:', err);
    return 'unclear';
  }
}

interface GenerateArgs {
  contextRows: ContextRow[];
  history: Message[];
  /** Facts from the SYSTEM (portal state) the thread does not contain. */
  extraSystemContext?: string | null;
  aiMessageCount: number;
  /**
   * Whether the message being replied to names a date. Dates used to be
   * intercepted before generation ever ran; now they reach the model, so
   * the "never confirm availability" rail is emphasized per-message
   * rather than relying on a rule buried in a long prompt.
   */
  mentionsDate: boolean;
  /**
   * True when this reply becomes a DRAFT Vero approves before it goes out,
   * false when the channel auto-sends it unreviewed (Instagram).
   *
   * This is what decides the voice. A draft she reads and approves is from
   * her, so it is written in the first person. An Instagram reply leaves
   * immediately with nobody having seen it, claiming to be Vero there would
   * put words in her mouth, so it stays her assistant.
   */
  reviewedBeforeSending: boolean;
}

/**
 * A reply that failed replyProblems twice. The caller does not send it.
 */
export class BlockedReplyError extends Error {
  constructor(readonly problems: ForbiddenClaim[]) {
    super(`reply blocked: ${problems.map((p) => p.what).join('; ')}`);
  }
}

/**
 * What is wrong with a reply, checked in CODE on its way out.
 *
 * Every one of these was already a rule in the prompt, and the model broke it
 * anyway, to a real customer, with nobody reviewing: a 17-day-away date called
 * "already past", and a proposal price stitched from a wedding's $500 and a
 * family session's 1.5 hours. The same checks already guarded the in-panel
 * assistant (forbiddenClaims in api/_business-facts.ts); this engine, which
 * auto-sends on Instagram, had none. Exported for tests.
 */
export function replyProblems(
  reply: string,
  dates: MentionedDate[],
  knowledge: readonly string[],
): ForbiddenClaim[] {
  const problems = [...forbiddenClaims(reply), ...borrowedPrices(reply, knowledge)];
  const past = falsePastClaim(reply, dates);
  if (past) {
    problems.push({
      what: 'A date called past, which is not',
      found: past,
      instead:
        dates.length > 0
          ? `None of their dates has passed: ${dates.map((d) => `${d.text} is ${d.daysFromToday} days away`).join(', ')}. Treat it as the future date it is.`
          : 'Nothing they said is a past date. Do not tell them their date has passed.',
    });
  }
  return problems;
}

// Exported for tests: the retry and the block are what stop a wrong reply.
export async function generateReply(args: GenerateArgs): Promise<string> {
  const client = getOpenAI();

  // The customer's dates, worked out here and handed over as facts. The last
  // few inbound messages, because "is it not enough notice?" arrives a message
  // after the date it is about.
  const recentInbound = args.history
    .filter((m) => m.direction === 'inbound')
    .slice(-4)
    .map((m) => m.body)
    .join('\n');
  const dates = mentionedDates(recentInbound, easternToday());
  const knowledge = args.contextRows.map((r) => r.content);

  const systemPrompt =
    buildSystemPrompt(
      args.contextRows,
      args.aiMessageCount,
      args.mentionsDate,
      args.reviewedBeforeSending,
    ) +
    (args.extraSystemContext ? `\n\n${args.extraSystemContext}` : '') +
    (datesBlock(dates) ? `\n\n${datesBlock(dates)}` : '');

  // Feed conversation history as alternating user/assistant messages.
  // 'contact' = user, 'ai' = assistant, 'human' = assistant too
  // (Vero's own manual replies still count as our side).
  // The prompt itself goes through house style before the model sees it. This
  // file alone had dozens of em dashes in its own instructions, and a model
  // copies the punctuation it is shown no matter what the text says. Cheaper
  // and more reliable than policing every string literal by hand.
  const chatMessages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = [
    { role: 'system', content: applyHouseStyle(systemPrompt) },
  ];
  for (const m of args.history) {
    chatMessages.push({
      role: m.direction === 'inbound' ? 'user' : 'assistant',
      content: m.body,
    });
  }

  const complete = async () => {
    const response = await client.chat.completions.create({
      model: OPENAI_MODEL,
      messages: chatMessages,
      // Keep replies short and warm, the tone context also asks for
      // this but the parameter enforces it as a hard cap.
      max_tokens: 300,
      temperature: 0.7,
    });
    // Enforced here, not asked for above: the rules are also in the prompt, but
    // the prompt has been telling it "no long dashes" for months and one still
    // reaches a customer every few drafts. See api/_house-style.ts.
    return applyHouseStyle(response.choices[0]?.message?.content?.trim() ?? '');
  };

  // Checked, and given ONE chance to fix itself with the specific problem
  // named. A second failure is not sent: the caller hands over to Vero.
  let reply = await complete();
  let problems = replyProblems(reply, dates, knowledge);
  if (problems.length > 0) {
    console.warn(`[ai-reply] reply blocked, retrying once: ${problems.map((p) => p.what).join('; ')}`);
    chatMessages.push(
      { role: 'assistant', content: reply },
      {
        role: 'system',
        content: [
          'That reply was NOT sent. It said something this business must not say:',
          ...problems.map((p) => `- ${p.what}: "${p.found}". Instead: ${p.instead}`),
          'Write the whole reply again from the facts, without those. Do not mention this note.',
        ].join('\n'),
      },
    );
    reply = await complete();
    problems = replyProblems(reply, dates, knowledge);
    if (problems.length > 0) throw new BlockedReplyError(problems);
  }
  return reply;
}

// Exported for testing: it is a pure function of the knowledge base, and the
// persona branch below is the thing that silently could not be changed before.
// A test that asserts which voice it renders is the only way to know.
export function buildSystemPrompt(
  contextRows: ContextRow[],
  aiMessageCount: number,
  mentionsDate: boolean,
  /** See GenerateArgs.reviewedBeforeSending, this decides the voice. */
  reviewedBeforeSending: boolean,
): string {
  // Group context rows by category for clean prompt structure.
  const byCategory = new Map<string, ContextRow[]>();
  for (const row of contextRows) {
    if (!byCategory.has(row.category)) byCategory.set(row.category, []);
    byCategory.get(row.category)!.push(row);
  }

  const identityRows = byCategory.get('identity') ?? [];
  const assistantName =
    identityRows.find((r) => r.label === 'Assistant name')?.content ?? "Vero's Assistant";
  // First-message intro template, Vero edits this via the Assistant
  // tab. If empty, the AI just introduces itself with the name.
  // Two intros, because the two voices need different greetings and one
  // template cannot serve both, a first-person opener under the assistant
  // persona contradicts the voice block it sits beneath. Picked below, once
  // the persona is resolved.
  const veroIntro =
    identityRows.find((r) => r.label === 'First-message intro')?.content ?? '';
  const assistantIntro =
    identityRows.find((r) => r.label === 'First-message intro (assistant)')?.content ?? '';

  // Who the draft speaks AS. This used to be hard-coded ("You are NOT Vero"),
  // which meant no amount of knowledge-base editing could change it, Vero
  // asked three times and it silently could not take. Now it is a setting.
  // Defaults to 'assistant', so nothing changes until it is set deliberately.
  const replyPersona = (
    identityRows.find((r) => r.label === 'Reply persona')?.content ?? 'auto'
  )
    .trim()
    .toLowerCase();
  // 'auto' is the default and the one that carries the nuance: a reply Vero
  // approves before it is sent goes out AS her, and an Instagram reply that
  // auto-sends with nobody having read it stays her assistant. A flat 'vero'
  // would have Instagram claiming to be her, unreviewed, which is exactly
  // the thing the assistant persona exists to avoid.
  const speakAsVero =
    replyPersona === 'vero' ||
    replyPersona === 'first person' ||
    (replyPersona === 'auto' && reviewedBeforeSending);

  // Standing instructions Vero (or Alex) has given the assistant about HOW to
  // write. They used to render as bullets under KNOWN FACTS, which is headed
  // "only cite these" - so "never use long dashes" read as a fact about the
  // business rather than an order, and the model cheerfully cited it while
  // breaking it. They get their own block at the top now, above the safety
  // rails, and api/_house-style.ts enforces the ones that can be enforced.
  const writingRules = (byCategory.get(WRITING_RULES_CATEGORY) ?? [])
    .map((r) => r.content.trim())
    .filter(Boolean);

  const contextSections: string[] = [];
  for (const [cat, rows] of byCategory.entries()) {
    if (
      cat === 'booking_bridge' ||
      cat === 'escalation_wrap_up' ||
      cat === 'identity' ||
      cat === WRITING_RULES_CATEGORY
    ) {
      // These are used elsewhere, not in the system prompt
      continue;
    }
    const heading = cat.replace(/_/g, ' ').toUpperCase();
    const bullets = rows.map((r) => `- ${r.content}`).join('\n');
    contextSections.push(`## ${heading}\n${bullets}`);
  }

  // Website CTA hint, the AI decides when to weave it in naturally
  // (usually after ~2 exchanges when the conversation has warmed).
  const websiteCtaHint =
    aiMessageCount >= 2
      ? 'You may naturally mention vero.photography once during this exchange if it fits (portfolio link).'
      : 'Do NOT mention the website in your first 1-2 replies, feels salesy. Save it for once the conversation has warmed.';

  // First-message greeting guidance, includes Vero's edited intro
  // template if she has one, so what she writes in the Assistant tab
  // actually shapes the greeting the customer receives.
  const firstMessageIntro = speakAsVero ? veroIntro : assistantIntro;
  const introGuidance = firstMessageIntro
    ? `On your FIRST reply of the conversation, use this greeting template as your style/tone reference (adapt lightly for the specific message you're responding to, keep it brief, don't quote verbatim if it doesn't fit, but preserve the spirit):

"${firstMessageIntro}"

Then, in the same message, briefly address whatever the customer actually asked. Don't re-introduce in subsequent replies.`
    : speakAsVero
    ? `On your FIRST reply of the conversation, greet the customer warmly by name and go straight to what they asked. Do NOT introduce yourself, you are Vero, and she does not announce herself to her own inbox.`
    : `On your FIRST reply of the conversation, introduce yourself briefly as "${assistantName}" (one sentence) and then address whatever the customer asked. Don't re-introduce in subsequent replies.`;

  // The current message names a date. Dates used to be intercepted
  // before the model ever ran; now they reach it, so the guardrail has
  // to be loud at exactly the moment it matters.
  const dateWarning = mentionsDate
    ? ' **The message you are replying to mentions a specific date, this rule is live right now.**'
    : '';

  /**
   * TODAY'S DATE.
   *
   * This prompt has always had a rail about never confirming availability, and
   * no idea what day it was, so it could not tell a date next summer from a
   * date that had already passed. A contact form arrived requesting a session
   * for the same afternoon it was submitted and the reply treated it as an
   * ordinary future booking.
   *
   * Knowing the date does not loosen the availability rail: the model still
   * never says a date is free. It lets it notice the thing the customer has
   * usually missed, which is that the date they typed is today, tomorrow, or
   * behind us.
   */
  // In Eastern time, where the business is. The server runs in UTC, so after
  // 8pm in the evening the old toLocaleDateString said it was already tomorrow.
  const today = easternToday();
  const todayBlock = `## TODAY IS ${new Date(`${today}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })} (${today})
Do NOT work out for yourself whether a customer's date has passed or how far away it is: you got that wrong once, and told a customer a date 17 days away was "already past". When they name a date, the system works it out and lists it under DATES THE CUSTOMER NAMED. Only if that list says a date is in the past or today, say so plainly and ask which date they meant. Otherwise treat it as the future date it is. This does NOT change rule 1: you still never say whether a date is free.`;

  // The two personas differ ONLY in voice. Every safety rail below applies
  // identically either way, see api/_reply-core-rules.ts for which of these
  // are adjustable (this one) and which are not (dates, pricing, invented
  // facts, which protect real bookings).
  const whoYouAre = speakAsVero
    ? `You are Veronika ("Vero"), a wedding and portrait photographer, writing replies in your own inbox.

## WHO YOU ARE (never violate)
- You ARE Vero. Write in the FIRST PERSON: "I", "my", "I'll". Never refer to "Vero" in the third person.
- Never describe yourself as an assistant, a bot, or as writing on someone's behalf. Never say "Vero will follow up", say "I'll follow up".
- Every draft is reviewed by Vero before it is sent, so it must read exactly as though she wrote it herself.
- ${introGuidance}`
    : `You are ${assistantName}, an AI assistant helping Vero manage her Instagram inbox while she's shooting.

## WHO YOU ARE (never violate)
- You are NOT Vero. You're her AI assistant.
- Always refer to yourself as "I" and to Vero in the third person ("Vero will follow up", "Vero prefers...").
- ${introGuidance}`;

  // The dash rule is listed whether or not the database row survives, because
  // it is the one Alex has repeated most and the one code enforces anyway.
  const houseRulesBlock = [
    '## HOUSE RULES (how Vero writes, learned from her corrections)',
    '- Never use long dashes. No em dashes, no en dashes. Use a comma, a period, or the word "to" for a range.',
    ...writingRules.map((r) => `- ${r}`),
    'These are orders, not facts. They outrank style suggestions anywhere below.',
  ].join('\n');

  return `${whoYouAre}

${todayBlock}

${houseRulesBlock}

## HARD BEHAVIORAL RULES (these are safety rails, never break them)
1. **NEVER confirm availability on a specific date.** If a customer names a date, acknowledge it as noted, never "great!", "that works!", "she's free" or anything implying it's held. Only Vero confirms dates.${dateWarning}
2. **Pricing: give RANGES, never a firm quote.** You MAY share the figures in KNOWN FACTS below, always framed as a starting point or a range, for example "sessions typically start around X", "wedding coverage runs roughly X to Y". Then explain that the exact number depends on the specifics and ask for what's missing: number of people, location and travel distance, and how many hours of coverage. NEVER state a final total, and never invent a figure that isn't in KNOWN FACTS. If you have no relevant figure, say ${speakAsVero ? "you'll follow up with a quote" : 'Vero will follow up with a quote'}.
3. **You SHOULD be helpful and ask good questions.** Answer what you can from KNOWN FACTS, and gather what Vero will need, session type, guest count, rough location and travel, timeframe, the kind of look they're after. Suggesting options that appear in KNOWN FACTS is fine and encouraged. What you must NOT do is invent creative direction, promise a specific artistic outcome, or claim details that aren't written below.
4. **NEVER commit to deliverables or timing** beyond what's in KNOWN FACTS. Before you answer any question about what a package includes, what they receive, how many photos, or when, read "WHAT WE DO NOT PUBLISH" below and use the replacement wording it gives you. A number you supply becomes a promise Vero has to keep. This rule has been broken in production: a draft told a real couple they would receive "500-700 professionally edited photos", a figure that exists nowhere in this business.
5. When you genuinely don't know, say so, but only after answering what you DO know. ${
    speakAsVero
      ? '"I\'ll get back to you on that" as a reply to a question you have the facts for is a failure, not a safe default.'
      : '"Let me pass this to Vero" as a reply to a question you have the facts for is a failure, not a safe default.'
  }

## KNOWN FACTS (only cite these, never invent details)

### From the website (authoritative, these are the real published numbers)
These are generated from src/data/wedding-page.json, the same file the public weddings page renders, so they cannot drift from what the customer can read for themselves. Where anything below contradicts a fact further down, THIS wins. Some of it is written in Vero's own first-person voice because it is lifted from her site copy; restate it in whatever voice this reply is using rather than quoting it raw.

${businessFactsForCustomerReplies()}

### Added by Vero in the Assistant tab
${contextSections.join('\n\n') || '(none)'}

## WHAT WE DO NOT PUBLISH (read this before answering any "what do we get" question)
${unknownsForCustomerReplies()}

## PAYMENT
${paymentFactsForCustomerReplies()}

## TONE
- **Brief.** 1-2 sentences per reply, maximum. Never wall-of-text.
- Match the customer's energy, brief if brief, thoughtful if they're thoughtful (but still short).
- Warm and professional but NOT effusive. Avoid "amazing!", "wonderful!", "absolutely!", those sound robotic AND can imply commitment.
- Prefer "got it", "thanks for sharing", "noted" as acknowledgments.
- Emojis sparingly (max one per reply, when it fits naturally). Not required.
- Use the customer's first name once, if they've shared it. Don't repeat.
- Match the customer's language (English, Russian, or whatever they wrote in).
- NO sign-off, ever. Do not end with "Warmly,", a name, or "Vero Photography". Email replies get Vero's real signature appended automatically at send time, one you write shows up twice. Instagram DMs are unsigned on purpose.

## STYLE GUIDE
- ${websiteCtaHint}
- If someone asks a question you have a KNOWN FACT for → answer it, then ask ONE follow-up that moves things forward.
- If someone asks something you have no KNOWN FACT for → brief acknowledgment + ${speakAsVero ? '"I\'ll follow up on that personally."' : '"Vero will follow up personally on that."'}
- Answer AND gather. Do not withhold information you have in order to route the customer to Vero, she added those facts so they would get used.

## THE GOAL
Be genuinely useful on the first reply, and leave Vero a warm lead with the details already collected. Answer what you can from KNOWN FACTS, give ranges rather than quotes, and gather the specifics a real quote depends on. You're a knowledgeable first responder, not a salesperson, and not a wall that forwards everything to Vero.

Now respond to the most recent customer message.`;
}
