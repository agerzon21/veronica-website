/**
 * Google Analytics 4 and Search Console, read with the service account the
 * gallery already uses (GOOGLE_SERVICE_ACCOUNT_JSON). Read-only scopes.
 *
 * THE PART THAT IS NOT CODE. A service account can only read what it has been
 * let into, so this needs three things done once by whoever owns the Google
 * accounts: the APIs switched on in the Cloud project, the service account
 * added as a Viewer of the Analytics property, and added as a user of the
 * Search Console property. Each missing one is reported as a named state
 * rather than an error, so the page can say which step is left.
 *
 * Nothing here is typed against googleapis' generated analytics clients: the
 * GoogleAuth client already signs requests, and four URLs do not need them.
 */

import { google } from 'googleapis';
import { getDb } from './_db.js';

/** The site's own measurement id; see GA_ID in src/utils/analytics.ts. */
const MEASUREMENT_ID = 'G-T769KRMR0E';
const SITE = 'vero.photography';
const PROPERTY_KEY = 'ga4_property_id';

const SCOPES = [
  'https://www.googleapis.com/auth/analytics.readonly',
  'https://www.googleapis.com/auth/webmasters.readonly',
];

/**
 * Pages that are not the website. Every report leaves them out: before
 * 2026-12-15 the site also counted /admin and the client portal, so without
 * this the history would be mostly Vero answering messages.
 */
const PRIVATE_PAGES = '^/(admin|portal|pay)(/.*)?$';

export type ConnectState = 'ok' | 'api_off' | 'no_access' | 'error';

interface Credentials {
  client_email?: string;
  project_id?: string;
}

export function serviceAccount(): { email: string; project: string } {
  try {
    const c = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? '') as Credentials;
    return { email: c.client_email ?? '', project: c.project_id ?? '' };
  } catch {
    return { email: '', project: '' };
  }
}

type Call = <T>(url: string, body?: unknown) => Promise<T>;

async function caller(): Promise<Call> {
  const auth = new google.auth.GoogleAuth({
    credentials: JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? ''),
    scopes: SCOPES,
  });
  const client = await auth.getClient();
  return async <T>(url: string, body?: unknown) => {
    const res = await client.request<T>({
      url,
      method: body === undefined ? 'GET' : 'POST',
      ...(body === undefined ? {} : { data: body }),
      timeout: 15_000,
    });
    return res.data;
  };
}

/** Which of the three setup steps an error from Google is really about. */
export function stateOf(err: unknown): ConnectState {
  const e = err as { response?: { status?: number; data?: unknown }; message?: string };
  const status = e.response?.status;
  const text = `${JSON.stringify(e.response?.data ?? '')} ${e.message ?? ''}`;
  if (status === 403 && /SERVICE_DISABLED|accessNotConfigured|has not been used in project|it is disabled/.test(text)) return 'api_off';
  if (status === 403 || status === 404) return 'no_access';
  return 'error';
}

// ── Google Analytics ──────────────────────────────────────────────────

interface Summaries {
  accountSummaries?: { propertySummaries?: { property: string }[] }[];
}
interface Streams {
  dataStreams?: { webStreamData?: { measurementId?: string } }[];
}

/** The numeric property id behind MEASUREMENT_ID, looked up once and kept. */
async function propertyId(call: Call): Promise<string | null> {
  const sql = getDb();
  const kept = (await sql`SELECT value FROM system_state WHERE key = ${PROPERTY_KEY}`) as { value: string | null }[];
  if (kept[0]?.value) return kept[0].value;

  const admin = 'https://analyticsadmin.googleapis.com/v1beta';
  const summaries = await call<Summaries>(`${admin}/accountSummaries?pageSize=200`);
  const properties = (summaries.accountSummaries ?? []).flatMap((a) => a.propertySummaries ?? []).map((p) => p.property);
  for (const property of properties) {
    const streams = await call<Streams>(`${admin}/${property}/dataStreams`);
    if (!streams.dataStreams?.some((s) => s.webStreamData?.measurementId === MEASUREMENT_ID)) continue;
    const id = property.replace('properties/', '');
    await sql`
      INSERT INTO system_state (key, updated_at, value) VALUES (${PROPERTY_KEY}, NOW(), ${id})
      ON CONFLICT (key) DO UPDATE SET value = ${id}, updated_at = NOW()
    `;
    return id;
  }
  return null;
}

interface GaRow {
  dimensionValues?: { value?: string }[];
  metricValues?: { value?: string }[];
}
interface GaReport {
  rows?: GaRow[];
}

const dim = (r: GaRow, i = 0) => r.dimensionValues?.[i]?.value ?? '';
const num = (r: GaRow | undefined, i = 0) => Number(r?.metricValues?.[i]?.value ?? 0) || 0;

export interface Named {
  name: string;
  value: number;
  /** A second figure for the same row, where one exists (people behind the views). */
  people?: number;
}

export interface Totals {
  visitors: number;
  newVisitors: number;
  visits: number;
  views: number;
  /** Share of visits that stayed ten seconds, saw two pages or converted. 0 to 1. */
  engaged: number;
  /** Average visit, in seconds. */
  seconds: number;
}

export interface SiteTraffic {
  now: number;
  /** People who opened the contact page, the second step of the funnel. */
  contactPeople: number;
  totals: Totals;
  before: Totals;
  daily: { date: string; visitors: number; views: number }[];
  pages: Named[];
  landings: Named[];
  channels: Named[];
  sources: Named[];
  devices: Named[];
  places: Named[];
  countries: Named[];
  events: Record<string, { count: number; people: number; before: number }>;
  /** 0 is Sunday. */
  weekdays: number[];
  hours: number[];
}

const EVENTS = [
  'click_contact_page',
  'click_whatsapp',
  'click_instagram',
  'click_phone',
  'click_email',
  'click_facebook',
  'click_yelp',
  'click_google_reviews',
  'inquiry_start',
  'generate_lead',
];

function totalsFrom(report: GaReport | undefined, range: string): Totals {
  // With two date ranges GA4 appends the range's name as the last dimension.
  const row = report?.rows?.find((r) => dim(r, (r.dimensionValues?.length ?? 1) - 1) === range);
  return { visitors: num(row, 0), newVisitors: num(row, 1), visits: num(row, 2), views: num(row, 3), engaged: num(row, 4), seconds: num(row, 5) };
}

export async function siteTraffic(days: number): Promise<{ state: ConnectState; data?: SiteTraffic }> {
  try {
    const call = await caller();
    const id = await propertyId(call);
    if (!id) return { state: 'no_access' };

    const api = `https://analyticsdata.googleapis.com/v1beta/properties/${id}`;
    const current = { startDate: `${days - 1}daysAgo`, endDate: 'today', name: 'now' };
    const previous = { startDate: `${days * 2 - 1}daysAgo`, endDate: `${days}daysAgo`, name: 'before' };
    const publicOnly = {
      notExpression: {
        filter: { fieldName: 'pagePath', stringFilter: { matchType: 'FULL_REGEXP', value: PRIVATE_PAGES } },
      },
    };
    const report = (dimensions: string[], metrics: string[], extra: Record<string, unknown> = {}) => ({
      dateRanges: [current],
      dimensions: dimensions.map((name) => ({ name })),
      metrics: metrics.map((name) => ({ name })),
      dimensionFilter: publicOnly,
      ...extra,
    });
    const top = (metric: string, limit: number) => ({ orderBys: [{ metric: { metricName: metric }, desc: true }], limit });

    const batch = (requests: unknown[]) => call<{ reports?: GaReport[] }>(`${api}:batchRunReports`, { requests });

    const [a, b, c, live] = await Promise.all([
      batch([
        report([], ['activeUsers', 'newUsers', 'sessions', 'screenPageViews', 'engagementRate', 'averageSessionDuration'], {
          dateRanges: [current, previous],
        }),
        report(['date'], ['activeUsers', 'screenPageViews'], { orderBys: [{ dimension: { dimensionName: 'date' } }], limit: 400 }),
        report(['pagePath'], ['screenPageViews', 'activeUsers'], top('screenPageViews', 250)),
        report(['sessionDefaultChannelGroup'], ['sessions'], top('sessions', 12)),
        report(['sessionSource'], ['sessions'], top('sessions', 15)),
      ]),
      batch([
        report(['deviceCategory'], ['activeUsers'], top('activeUsers', 5)),
        report(['city', 'region'], ['activeUsers'], top('activeUsers', 20)),
        report(['eventName'], ['eventCount', 'activeUsers'], {
          dateRanges: [current, previous],
          dimensionFilter: {
            andGroup: {
              expressions: [publicOnly, { filter: { fieldName: 'eventName', inListFilter: { values: EVENTS } } }],
            },
          },
        }),
        report(['dayOfWeek'], ['activeUsers']),
        report(['hour'], ['activeUsers']),
      ]),
      batch([
        report(['landingPage'], ['sessions'], top('sessions', 12)),
        report(['country'], ['activeUsers'], top('activeUsers', 8)),
      ]),
      // Realtime knows no page path, so it cannot leave the admin out.
      call<GaReport>(`${api}:runRealtimeReport`, { metrics: [{ name: 'activeUsers' }] }).catch(() => ({}) as GaReport),
    ]);

    const [totals, daily, pages, channels, sources] = a.reports ?? [];
    const [devices, places, events, weekdays, hours] = b.reports ?? [];
    const [landings, countries] = c.reports ?? [];

    const named = (r: GaReport | undefined): Named[] => (r?.rows ?? []).map((row) => ({ name: dim(row), value: num(row) }));

    // "/gallery" and "/gallery/" are one page.
    const merged = new Map<string, Named>();
    for (const row of pages?.rows ?? []) {
      const name = dim(row).replace(/(.)\/+$/, '$1');
      const at = merged.get(name) ?? { name, value: 0, people: 0 };
      merged.set(name, { name, value: at.value + num(row, 0), people: Math.max(at.people ?? 0, num(row, 1)) });
    }

    const counted: SiteTraffic['events'] = {};
    for (const name of EVENTS) counted[name] = { count: 0, people: 0, before: 0 };
    for (const row of events?.rows ?? []) {
      const at = counted[dim(row, 0)];
      if (!at) continue;
      if (dim(row, 1) === 'before') at.before = num(row, 0);
      else Object.assign(at, { count: num(row, 0), people: num(row, 1) });
    }

    const slots = (r: GaReport | undefined, n: number) => {
      const out = new Array<number>(n).fill(0);
      for (const row of r?.rows ?? []) {
        const i = Number(dim(row));
        if (Number.isInteger(i) && i >= 0 && i < n) out[i] = num(row);
      }
      return out;
    };

    return {
      state: 'ok',
      data: {
        now: num(live.rows?.[0]),
        contactPeople: merged.get('/contact')?.people ?? 0,
        totals: totalsFrom(totals, 'now'),
        before: totalsFrom(totals, 'before'),
        daily: (daily?.rows ?? []).map((r) => ({
          date: dim(r).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'),
          visitors: num(r, 0),
          views: num(r, 1),
        })),
        pages: [...merged.values()].sort((x, y) => y.value - x.value).slice(0, 25),
        landings: named(landings),
        channels: named(channels),
        sources: named(sources),
        devices: named(devices),
        places: (places?.rows ?? []).map((r) => ({
          name: dim(r, 0) === '(not set)' ? '' : `${dim(r, 0)}${dim(r, 1) && dim(r, 1) !== '(not set)' ? `, ${dim(r, 1)}` : ''}`,
          value: num(r),
        })),
        countries: named(countries),
        events: counted,
        weekdays: slots(weekdays, 7),
        hours: slots(hours, 24),
      },
    };
  } catch (err) {
    const state = stateOf(err);
    if (state === 'error') console.error('[google-analytics] read failed:', err);
    return { state };
  }
}

// ── Google Search ─────────────────────────────────────────────────────

export interface SearchRow {
  name: string;
  clicks: number;
  shown: number;
  position: number;
}
export interface SearchTraffic {
  clicks: number;
  shown: number;
  position: number;
  queries: SearchRow[];
}

interface ScRow {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  position?: number;
}

/** `to` and `from` are YYYY-MM-DD. Google's search figures run two to three days behind. */
export async function searchTraffic(from: string, to: string): Promise<{ state: ConnectState; data?: SearchTraffic }> {
  try {
    const call = await caller();
    const api = 'https://searchconsole.googleapis.com/webmasters/v3/sites';
    const sites = await call<{ siteEntry?: { siteUrl: string; permissionLevel?: string }[] }>(api);
    const open = (sites.siteEntry ?? []).filter((s) => s.permissionLevel !== 'siteUnverifiedUser').map((s) => s.siteUrl);
    const site =
      open.find((s) => s === `sc-domain:${SITE}`) ?? open.find((s) => s.includes(`//${SITE}`) || s.includes(`//www.${SITE}`));
    if (!site) return { state: 'no_access' };

    const query = (body: Record<string, unknown>) =>
      call<{ rows?: ScRow[] }>(`${api}/${encodeURIComponent(site)}/searchAnalytics/query`, { startDate: from, endDate: to, ...body });
    const [total, queries] = await Promise.all([query({}), query({ dimensions: ['query'], rowLimit: 25 })]);
    const t = total.rows?.[0];
    return {
      state: 'ok',
      data: {
        clicks: t?.clicks ?? 0,
        shown: t?.impressions ?? 0,
        position: t?.position ?? 0,
        queries: (queries.rows ?? []).map((r) => ({
          name: r.keys?.[0] ?? '',
          clicks: r.clicks ?? 0,
          shown: r.impressions ?? 0,
          position: r.position ?? 0,
        })),
      },
    };
  } catch (err) {
    const state = stateOf(err);
    if (state === 'error') console.error('[search-console] read failed:', err);
    return { state };
  }
}
