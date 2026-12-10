/**
 * Admin: get full detail for a single portal, including payment entries and
 * the charges added to the booking after the fact.
 *
 * POST { password, id }
 *   → 200 { success, portal, payments, charges }
 *   → 401 on bad admin password
 *   → 404 if no portal with that id
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getDb } from '../_db.js';
import { makeGalleryPreviewToken } from '../portal/_gallery-gate.js';
import { isStripeTestMode } from '../_stripe.js';
import { requireAdmin } from '../_admin-auth.js';
import { salesTaxModeOf, type SalesTaxMode } from '../../src/data/sales-tax.js';
import { cardPricingOf, type CardPricing } from '../../src/data/payment-handles.js';

type PortalRow = {
  id: string;
  mode: 'simple' | 'full';
  session_type: string | null;
  partner_1_first_name: string | null;
  partner_2_first_name: string | null;
  partner_1_full_name: string | null;
  partner_2_full_name: string | null;
  client_display_name: string | null;
  client_email: string | null;
  client_phone: string | null;
  session_location: string | null;
  session_locations: unknown;
  client_password_hash: string | null;
  event_date: string | null;
  gallery_password: string;
  gallery_enabled: boolean;
  drive_url: string | null;
  gallery_delivered_at: string | null;
  gallery_expires_at: string | null;
  contract_status: 'none' | 'pending' | 'signed' | 'void';
  contract_template_key: string;
  contract_body: string | null;
  contract_variables: Record<string, string> | null;
  contract_signed_at: string | null;
  contract_signed_pdf_url: string | null;
  contract_total_amount: string | null;
  contract_retainer_amount: string | null;
  paid_to_date: string;
  payment_plan_enabled: boolean;
  setup_token: string | null;
  invite_email_id: string | null;
  delivery_email_id: string | null;
  delivery_email_sent_at: string | null;
  invite_sent_at: string | null;
  setup_token_expires_at: string | null;
  // Per-event insurance. See migration 047 and api/admin/_portal-insurance.ts:
  // cover is bought per event because there is no annual policy, so what was
  // actually bought for THIS booking lives on the booking.
  insurance_status: string;
  insurance_trigger: string | null;
  insurance_note: string | null;
  insurance_billable: boolean;
  insurance_estimate: string | null;
  insurance_actual: string | null;
  insurance_provider: string | null;
  insurance_policy_ref: string | null;
  insurance_document_url: string | null;
  insurance_additional_insured: string | null;
  insurance_purchased_at: string | null;
  insurance_charge_id: string | null;
  created_at: string;
  updated_at: string;
};

type PaymentRow = {
  id: string;
  amount: string;
  method: string | null;
  note: string | null;
  paid_at: string;
  created_at: string;
  /**
   * 'tip' rows are in this list but are NOT in paid_to_date (migration 043).
   * The client screen must not sum this array to reach a balance, and the
   * Paid stat it shows comes off the portal row rather than from here.
   */
  kind: 'payment' | 'tip';
  /** How it arrived and whether it cleared: what decides which payments were DIRECT. */
  source: 'manual' | 'stripe';
  /**
   * What the row settled when not all of it: a card payment on a dual-priced
   * booking (migration 054). Null: the whole amount counts.
   */
  credited_amount: string | null;
  status: string;
};

type ChargeRow = {
  id: string;
  amount: string;
  reason: string;
  note: string | null;
  charged_at: string;
  created_at: string;
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }

  const auth = await requireAdmin(req.body?.password);
  if (!auth.ok) return res.status(auth.status).json({ success: false, error: auth.error });

  const id = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
  if (!id) return res.status(400).json({ success: false, error: 'id required' });

  try {
    const sql = getDb();
    /**
     * The invite columns arrive with migration 030, which is applied by hand.
     * Between this code deploying and that migration running, they do not
     * exist, and the first version of this change put them straight into the
     * SELECT, which made every portal detail request 500 and took down the
     * whole client screen. A missing nicety must degrade to null, never take
     * the page with it, so they are fetched separately and allowed to fail.
     */
    const rows = (await sql`
      select id, mode, session_type,
             partner_1_first_name, partner_2_first_name,
             partner_1_full_name, partner_2_full_name,
             client_display_name, client_email, client_phone, client_password_hash, event_date,
             session_location, session_locations,
             gallery_password, gallery_enabled, drive_url,
             gallery_delivered_at, gallery_expires_at,
             contract_status, contract_template_key, contract_body, contract_variables,
             contract_signed_at, contract_signed_pdf_url,
             contract_total_amount, contract_retainer_amount, paid_to_date,
             payment_plan_enabled,
             setup_token, setup_token_expires_at,
             insurance_status, insurance_trigger, insurance_note, insurance_billable,
             insurance_estimate, insurance_actual, insurance_provider, insurance_policy_ref,
             insurance_document_url, insurance_additional_insured, insurance_purchased_at,
             insurance_charge_id,
             created_at, updated_at
      from client_portals
      where id = ${id}
      limit 1
    `) as PortalRow[];
    let invite: {
      invite_email_id: string | null;
      invite_sent_at: string | null;
      delivery_email_id?: string | null;
      delivery_email_sent_at?: string | null;
    } = {
      invite_email_id: null,
      invite_sent_at: null,
    };
    try {
      const inviteRows = (await sql`
        select invite_email_id, invite_sent_at, delivery_email_id, delivery_email_sent_at
        from client_portals where id = ${id} limit 1
      `) as Array<typeof invite>;
      if (inviteRows.length > 0) invite = inviteRows[0];
    } catch {
      /* pre-migration-030 database, the Account section simply shows no
         delivery line, which is exactly what it showed before this existed */
    }
    if (rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Portal not found' });
    }
    const r = { ...rows[0], ...invite };

    /**
     * Other bookings on the same day.
     *
     * NOT a conflict check and deliberately not a block. Three dates in the
     * real data already carry two bookings each, including two weddings on one
     * August Saturday, so she plainly takes more than one booking a day on
     * purpose. A hard rule would refuse work she has already accepted.
     *
     * It matters more once clients can pay by card, because the contracts say
     * a date is not held until the retainer arrives. A client paying at 2am
     * for a day another client is already on should not be refused, since she
     * may well want both, but she should not have to find out by accident
     * either.
     *
     * Allowed to fail for the same reason the invite lookup is: a query that
     * adds a nicety must never take the client screen down with it.
     */
    let sameDate: Array<{ id: string; client_display_name: string | null; session_type: string | null }> = [];
    try {
      if (rows[0]?.event_date) {
        sameDate = (await sql`
          select id, client_display_name, session_type
          from client_portals
          where event_date = ${rows[0].event_date} and id <> ${id}
          order by created_at asc
          limit 5
        `) as typeof sameDate;
      }
    } catch {
      /* never worth failing the page over */
    }

    /**
     * The client's other sessions: full bookings on the same email, which
     * share one login (portal/_account.ts). Shown on the record with links,
     * next to "Add a session for this client". Never worth failing over.
     */
    let sameClient: Array<{
      id: string;
      client_display_name: string | null;
      session_type: string | null;
      contract_template_key: string | null;
      event_date: string | null;
      contract_status: string | null;
      contract_total_amount: string | number | null;
      regular_amount: string | number | null;
      package_id: string | null;
      // What the client's "Your sessions" page shows for it, so the admin's
      // portal preview can draw that page (AdminPortalPreview).
      contract_retainer_amount?: string | number | null;
      paid_to_date?: string | number | null;
      charges_total?: number;
      sales_tax?: string | null;
      complimentary?: boolean | null;
      has_gallery?: boolean;
      has_password?: boolean;
      gallery_delivered_at?: string | null;
      gallery_expires_at?: string | null;
      created_at?: string;
      event_title?: string | null;
      event_location?: string | null;
      session_location?: string | null;
    }> = [];
    try {
      if (rows[0].client_email && rows[0].mode === 'full') {
        sameClient = (await sql`
          select id, client_display_name, session_type, contract_template_key, event_date,
                 contract_status, contract_total_amount, regular_amount, package_id,
                 contract_retainer_amount, paid_to_date, sales_tax, complimentary,
                 drive_url is not null as has_gallery, client_password_hash is not null as has_password,
                 gallery_delivered_at, gallery_expires_at, created_at, session_location,
                 contract_variables->>'event_title' as event_title,
                 contract_variables->>'event_location' as event_location,
                 (select coalesce(sum(pc.amount), 0) from portal_charges pc where pc.client_portal_id = client_portals.id)::float8 as charges_total
          from client_portals
          where mode = 'full' and lower(client_email) = lower(${rows[0].client_email}) and id <> ${id}
          order by event_date asc nulls last, created_at asc
        `) as typeof sameClient;
        // Numbers on the wire, like the booking's own amounts below.
        for (const b of sameClient) {
          b.contract_total_amount = b.contract_total_amount != null ? parseFloat(String(b.contract_total_amount)) : null;
          b.regular_amount = b.regular_amount != null ? parseFloat(String(b.regular_amount)) : null;
          b.contract_retainer_amount = b.contract_retainer_amount != null ? parseFloat(String(b.contract_retainer_amount)) : null;
          b.paid_to_date = b.paid_to_date != null ? parseFloat(String(b.paid_to_date)) : 0;
        }
      }
    } catch {
      /* never worth failing the page over */
    }

    const payments = (await sql`
      select id, amount, method, note, paid_at, created_at,
             coalesce(kind, 'payment') as kind,
             coalesce(source, 'manual') as source, status, credited_amount
      from payment_entries
      where client_portal_id = ${id}
      order by paid_at desc, created_at desc
    `) as PaymentRow[];

    /**
     * Charges arrive with migration 035, applied by hand like 030 above, so
     * this is fetched separately and allowed to fail for exactly the reason
     * the invite columns are: a table this deploy expects and the database
     * does not have yet must cost the Payments section its charge list, not
     * take the whole client screen down.
     *
     * The total is summed from the rows rather than read back off
     * client_portals.charges_total, so the number in the stat row can never
     * disagree with the lines listed underneath it.
     */
    let charges: ChargeRow[] = [];
    try {
      charges = (await sql`
        select id, amount, reason, note, charged_at, created_at
        from portal_charges
        where client_portal_id = ${id}
        order by charged_at desc, created_at desc
      `) as ChargeRow[];
    } catch {
      /* pre-migration-035 database: no charges exist, so none are shown */
    }
    const chargesTotal = charges.reduce((sum, c) => sum + parseFloat(c.amount), 0);

    /**
     * Shot for free, for family or friends (migration 048). Fetched on its own
     * and allowed to fail like the charges above, so a deploy that lands before
     * the column exists shows nothing marked free instead of an error screen.
     */
    let complimentary = false;
    try {
      const freeRows = (await sql`
        select complimentary from client_portals where id = ${id}
      `) as Array<{ complimentary: boolean }>;
      complimentary = freeRows[0]?.complimentary === true;
    } catch {
      /* pre-migration-048 database: nothing is marked free */
    }

    /** Archived (migration 059). Allowed to fail the same way. */
    let archivedAt: string | null = null;
    try {
      const archRows = (await sql`
        select archived_at from client_portals where id = ${id}
      `) as Array<{ archived_at: string | Date | null }>;
      archivedAt = archRows[0]?.archived_at ? new Date(archRows[0].archived_at).toISOString() : null;
    } catch {
      /* pre-migration-059 database: nothing is archived */
    }

    /** Pennsylvania sales tax (migration 049). Allowed to fail the same way. */
    let salesTax: SalesTaxMode = 'absorbed';
    try {
      const taxRows = (await sql`
        select sales_tax from client_portals where id = ${id}
      `) as Array<{ sales_tax: string }>;
      salesTax = salesTaxModeOf(taxRows[0]?.sales_tax);
    } catch {
      /* pre-migration-049 database: no booking adds tax */
    }

    /** Who pays the card fee (migration 054). Allowed to fail the same way. */
    let cardPricing: CardPricing = 'single';
    try {
      const pricingRows = (await sql`
        select card_pricing from client_portals where id = ${id}
      `) as Array<{ card_pricing: string }>;
      cardPricing = cardPricingOf(pricingRows[0]?.card_pricing);
    } catch {
      /* pre-migration-054 database: one price for every method */
    }

    /** Booked as part of a package (migration 057). Allowed to fail the same way. */
    let packageInfo: { package_id: string | null; regular_amount: number | null } = { package_id: null, regular_amount: null };
    try {
      const k = (await sql`select package_id, regular_amount::float8 as regular_amount from client_portals where id = ${id}`) as Array<{ package_id: string | null; regular_amount: number | null }>;
      if (k[0]) packageInfo = k[0];
    } catch {
      /* pre-migration-057 database: nothing was booked as a package */
    }

    /** When something was last actually sent to this client (see _portals.ts). Allowed to fail. */
    let lastContactAt: string | null = null;
    try {
      const lc = (await sql`
        select max(m.sent_at) as at
        from conversations c
        join messages m on m.conversation_id = c.id and m.direction = 'outbound' and coalesce(m.status, 'sent') = 'sent'
        where c.linked_client_portal_id = ${id}
           or (c.platform = 'email' and c.external_user_id = lower(${rows[0].client_email ?? ''}))
      `) as Array<{ at: string | Date | null }>;
      lastContactAt = lc[0]?.at ? new Date(lc[0].at).toISOString() : null;
    } catch {
      /* the record is still served */
    }

    /** This session's own discount (migration 058). Allowed to fail the same way. */
    let discountInfo: { discount_amount: number | null; discount_label: string | null } = { discount_amount: null, discount_label: null };
    try {
      const d = (await sql`select discount_amount::float8 as discount_amount, discount_label from client_portals where id = ${id}`) as Array<typeof discountInfo>;
      if (d[0]) discountInfo = d[0];
    } catch {
      /* pre-migration-058 database: nothing is discounted */
    }

    /** The gallery page's own title (migration 055). Allowed to fail the same way. */
    let galleryTitle: string | null = null;
    try {
      const g = (await sql`select gallery_title from client_portals where id = ${id}`) as Array<{ gallery_title: string | null }>;
      galleryTitle = g[0]?.gallery_title ?? null;
    } catch {
      /* pre-migration-055 database: no gallery has a title */
    }

    /**
     * Five fields the CLIENT portal view renders that this endpoint never
     * needed, added so the admin panel can render that exact component in a
     * read-only preview rather than a second copy of it that drifts.
     *
     * Nothing new is queried. contract_variables is already selected above,
     * and tips come out of the payments list already loaded; a tip is a
     * payment_entries row with kind='tip' and is deliberately NOT in
     * paid_to_date (migration 043), which is why it has to be summed
     * separately rather than read off a column.
     *
     * Purely additive: no existing key changes shape, so every current
     * consumer of this response is untouched.
     */
    const previewVars = (r.contract_variables ?? {}) as Record<string, unknown>;
    const previewStr = (k: string) =>
      typeof previewVars[k] === 'string' ? (previewVars[k] as string) : null;
    const tipsTotal = payments
      .filter((p) => p.kind === 'tip')
      .reduce((sum, p) => sum + parseFloat(p.amount), 0);

    return res.status(200).json({
      success: true,
      portal: {
        ...r,
        // Lets the admin's "Preview Client Gallery" button open a gallery that
        // has not been released yet. Minted here because this endpoint is
        // already behind requireAdmin, and short lived, so a link pasted
        // somewhere by accident stops working on its own.
        gallery_preview_token: makeGalleryPreviewToken(r.id),
        same_date_bookings: sameDate,
        same_client_bookings: sameClient,
        contract_total_amount: r.contract_total_amount ? parseFloat(r.contract_total_amount) : null,
        contract_retainer_amount: r.contract_retainer_amount ? parseFloat(r.contract_retainer_amount) : null,
        paid_to_date: parseFloat(r.paid_to_date),
        // Owed = contract_total_amount + charges_total - paid_to_date. Every
        // screen that prints a remaining balance needs this third number.
        charges_total: chargesTotal,
        complimentary,
        archived_at: archivedAt,
        sales_tax: salesTax,
        card_pricing: cardPricing,
        gallery_title: galleryTitle,
        package_id: packageInfo.package_id,
        regular_amount: packageInfo.regular_amount,
        discount_amount: discountInfo.discount_amount,
        last_contact_at: lastContactAt,
        discount_label: discountInfo.discount_label,
        // We never return the raw blob URL, only whether a signed PDF
        // exists. Clients access it via the signed download endpoint.
        contract_signed_pdf_available: !!r.contract_signed_pdf_url,
        contract_signed_pdf_url: undefined,
        // Onboarding state for the admin Account section. Surfaces
        // whether the client has finished welcome (set_a_password) vs
        // is still pending an invite.
        // Reads the HASH. It used to read the plaintext column, which
        // migration 025 emptied, so from that point every client reported
        // "no password" and Vero saw a Resend invite button for people whose
        // accounts already worked.
        client_has_password: !!r.client_password_hash,
        client_password_hash: undefined,
        // For the read-only client preview. See the note above.
        event_title: previewStr('event_title'),
        event_location: previewStr('event_location'),
        delivery_timeframe: previewStr('delivery_timeframe'),
        tips_total: tipsTotal,
        card_test_mode: isStripeTestMode(),
      },
      payments: payments.map((p) => ({
        id: p.id,
        amount: parseFloat(p.amount),
        method: p.method,
        note: p.note,
        paid_at: p.paid_at,
        created_at: p.created_at,
        // Selected already (coalesce(kind,'payment') above) but never returned.
        // The client view needs it: a tip is listed with the payments but is
        // NOT in paid_to_date (migration 043), so anything summing this array
        // without it reports the wrong balance.
        kind: p.kind === 'tip' ? ('tip' as const) : ('payment' as const),
        // Selected for the same reason and dropped here the same way, so the
        // screen took every card payment for one made directly and offered to
        // waive a card fee on money that came BY card. It also hides the
        // delete control the server refuses on a card row.
        source: p.source === 'stripe' ? ('stripe' as const) : ('manual' as const),
        status: p.status ?? null,
        // What the row settled, when not all of it (migration 054).
        credited_amount: p.credited_amount === null ? null : parseFloat(p.credited_amount),
      })),
      charges: charges.map((c) => ({
        id: c.id,
        amount: parseFloat(c.amount),
        reason: c.reason,
        note: c.note,
        charged_at: c.charged_at,
        created_at: c.created_at,
      })),
    });
  } catch (err) {
    console.error('[admin/portal-detail] handler failed:', err);
    return res.status(500).json({ success: false, error: 'Server error' });
  }
}
