/**
 * Dispatcher for /api/admin/* routes.
 *
 * Same pattern as api/portal.ts, one function fans out to
 * underscore-prefixed handler files under ./admin/ to stay under
 * Vercel's Hobby-plan 12-function ceiling. The `vercel.json` rewrite
 * maps /api/admin/X → /api/admin?action=X.
 *
 * Routes:
 *   POST /api/admin/portals          → ./admin/_portals.ts          (list)
 *   POST /api/admin/portals-create   → ./admin/_portals-create.ts   (create + invite)
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import portalsHandler from './admin/_portals.js';
import portalsCreateHandler from './admin/_portals-create.js';
import portalDetailHandler from './admin/_portal-detail.js';
import portalUpdateHandler from './admin/_portal-update.js';
import portalDeliverHandler from './admin/_portal-deliver.js';
import portalDeleteHandler from './admin/_portal-delete.js';
import portalArchiveHandler from './admin/_portal-archive.js';
import paymentLogHandler from './admin/_payment-log.js';
import portalInsuranceHandler from './admin/_portal-insurance.js';
import licenseStatusHandler from './admin/_license-status.js';
import resendInviteHandler from './admin/_resend-invite.js';
import portalPdfHandler from './admin/_portal-pdf.js';
import instagramStatusHandler from './admin/_instagram-status.js';
import instagramMarkRefreshedHandler from './admin/_instagram-mark-refreshed.js';
import whatsappStatusHandler from './admin/_whatsapp-status.js';
import journalListHandler from './admin/_journal-list.js';
import journalDetailHandler from './admin/_journal-detail.js';
import journalCreateHandler from './admin/_journal-create.js';
import journalUpdateHandler from './admin/_journal-update.js';
import journalDeleteHandler from './admin/_journal-delete.js';
import reviewsListHandler from './admin/_reviews-list.js';
import reviewsUpsertHandler from './admin/_reviews-upsert.js';
import reviewsDeleteHandler from './admin/_reviews-delete.js';
import reviewsAggregateHandler from './admin/_reviews-aggregate.js';
import reviewsCheckLinkHandler from './admin/_reviews-check-link.js';
import weddingsSettingsHandler from './admin/_weddings-settings.js';
import weddingsVendorsListHandler from './admin/_weddings-vendors-list.js';
import weddingsVendorsUpsertHandler from './admin/_weddings-vendors-upsert.js';
import weddingsVendorsDeleteHandler from './admin/_weddings-vendors-delete.js';
import leadsListHandler from './admin/_leads-list.js';
import leadsUpdateHandler from './admin/_leads-update.js';
import leadsDeleteHandler from './admin/_leads-delete.js';
import messagesListHandler from './admin/_messages-list.js';
import messagesDetailHandler from './admin/_messages-detail.js';
import messagesToggleAiHandler from './admin/_messages-toggle-ai.js';
import messagesToggleGlobalHandler from './admin/_messages-toggle-global.js';
import messagesSendHandler from './admin/_messages-send.js';
import messagesMarkReadHandler from './admin/_messages-mark-read.js';
import messagesTranslateHandler from './admin/_messages-translate.js';
import messagesSummaryHandler from './admin/_messages-summary.js';
import messagesSearchHandler from './admin/_messages-search.js';
import messagesOpenClientHandler from './admin/_messages-open-client.js';
import messagesMarkPromotionalHandler from './admin/_messages-mark-promotional.js';
import messagesMarkPersonalHandler from './admin/_messages-mark-personal.js';
import messagesCloseLeadHandler from './admin/_messages-close-lead.js';
import messagesStarHandler from './admin/_messages-star.js';
import logoutHandler from './admin/_logout.js';
import { requestHandler as loginCodeRequestHandler, verifyHandler as loginCodeVerifyHandler } from './admin/_login-code.js';
import usersHandler from './admin/_users.js';
import messagesDeleteHandler from './admin/_messages-delete.js';
import messagesDeliveryHandler from './admin/_messages-delivery.js';
import messagesDraftDiscardHandler from './admin/_messages-draft-discard.js';
import messagesDraftGenerateHandler from './admin/_messages-draft-generate.js';
import messagesSettingsHandler from './admin/_messages-settings.js';
import messagesResetHandler from './admin/_messages-reset.js';
import contextListHandler from './admin/_context-list.js';
import contextCreateHandler from './admin/_context-create.js';
import contextUpdateHandler from './admin/_context-update.js';
import contextDeleteHandler from './admin/_context-delete.js';
import galleryListHandler from './admin/_gallery-list.js';
import galleryUpdateHandler from './admin/_gallery-update.js';
import galleryDeleteHandler from './admin/_gallery-delete.js';
import gallerySyncNowHandler from './admin/_gallery-sync-now.js';
import gallerySettingsHandler from './admin/_gallery-settings.js';
import galleryBulkHandler from './admin/_gallery-bulk.js';
import assistantChatHandler from './admin/_assistant-chat.js';
import transcribeHandler from './admin/_transcribe.js';
import cronsListHandler from './admin/_crons-list.js';
import cronsToggleHandler from './admin/_crons-toggle.js';
import cronsRunNowHandler from './admin/_crons-run-now.js';
import cronsHistoryHandler from './admin/_crons-history.js';
import configHealthHandler from './admin/_config-health.js';
import paymentIssuesHandler from './admin/_payment-issues.js';
import salesTaxReportHandler from './admin/_sales-tax-report.js';
import droneLicenseHandler from './admin/_drone-license.js';
import taxDeadlinesHandler from './admin/_tax-deadlines.js';
import analyticsHandler from './admin/_analytics.js';
import rebuildHandler from './admin/_rebuild.js';
import rebuildStatusHandler from './admin/_rebuild-status.js';
import travelLinkHandler from './admin/_travel-link.js';
import moneySummaryHandler from './admin/_money-summary.js';
import moneyCostsHandler from './admin/_money-costs.js';
import moneySyncNowHandler from './admin/_money-sync-now.js';
import adsReportHandler from './admin/_ads-report.js';
import {
  publicKeyHandler as pushPublicKeyHandler,
  subscribeHandler as pushSubscribeHandler,
  unsubscribeHandler as pushUnsubscribeHandler,
  prefsGetHandler as pushPrefsGetHandler,
  prefsSetHandler as pushPrefsSetHandler,
  testHandler as pushTestHandler,
} from './admin/_push.js';

const HANDLERS: Record<
  string,
  (req: VercelRequest, res: VercelResponse) => Promise<unknown> | unknown
> = {
  portals: portalsHandler,
  analytics: analyticsHandler,
  'portals-create': portalsCreateHandler,
  'portal-detail': portalDetailHandler,
  'portal-update': portalUpdateHandler,
  'portal-deliver': portalDeliverHandler,
  'portal-delete': portalDeleteHandler,
  'portal-archive': portalArchiveHandler,
  'payment-log': paymentLogHandler,
  'portal-insurance': portalInsuranceHandler,
  'license-status': licenseStatusHandler,
  'resend-invite': resendInviteHandler,
  'portal-pdf': portalPdfHandler,
  'instagram-status': instagramStatusHandler,
  'instagram-mark-refreshed': instagramMarkRefreshedHandler,
  'whatsapp-status': whatsappStatusHandler,
  'journal-list': journalListHandler,
  'journal-detail': journalDetailHandler,
  'journal-create': journalCreateHandler,
  'journal-update': journalUpdateHandler,
  'journal-delete': journalDeleteHandler,
  'reviews-list': reviewsListHandler,
  'reviews-upsert': reviewsUpsertHandler,
  'reviews-delete': reviewsDeleteHandler,
  'reviews-aggregate': reviewsAggregateHandler,
  'reviews-check-link': reviewsCheckLinkHandler,
  'weddings-settings': weddingsSettingsHandler,
  'weddings-vendors-list': weddingsVendorsListHandler,
  'weddings-vendors-upsert': weddingsVendorsUpsertHandler,
  'weddings-vendors-delete': weddingsVendorsDeleteHandler,
  'leads-list': leadsListHandler,
  'leads-update': leadsUpdateHandler,
  'leads-delete': leadsDeleteHandler,
  'messages-list': messagesListHandler,
  'messages-detail': messagesDetailHandler,
  'messages-toggle-ai': messagesToggleAiHandler,
  'messages-toggle-global': messagesToggleGlobalHandler,
  'messages-send': messagesSendHandler,
  'messages-mark-read': messagesMarkReadHandler,
  'messages-translate': messagesTranslateHandler,
  'messages-summary': messagesSummaryHandler,
  'messages-search': messagesSearchHandler,
  'messages-open-client': messagesOpenClientHandler,
  'messages-reset': messagesResetHandler,
  'messages-settings': messagesSettingsHandler,
  'messages-draft-discard': messagesDraftDiscardHandler,
  'messages-draft-generate': messagesDraftGenerateHandler,
  'messages-delivery': messagesDeliveryHandler,
  'messages-delete': messagesDeleteHandler,
  'messages-mark-promotional': messagesMarkPromotionalHandler,
  'messages-mark-personal': messagesMarkPersonalHandler,
  'messages-close-lead': messagesCloseLeadHandler,
  'messages-star': messagesStarHandler,
  logout: logoutHandler,
  'login-code-request': loginCodeRequestHandler,
  'login-code-verify': loginCodeVerifyHandler,
  users: usersHandler,
  'context-list': contextListHandler,
  'context-create': contextCreateHandler,
  'context-update': contextUpdateHandler,
  'context-delete': contextDeleteHandler,
  'gallery-list': galleryListHandler,
  'gallery-update': galleryUpdateHandler,
  'gallery-delete': galleryDeleteHandler,
  'gallery-sync-now': gallerySyncNowHandler,
  'gallery-settings': gallerySettingsHandler,
  'gallery-bulk': galleryBulkHandler,
  'assistant-chat': assistantChatHandler,
  transcribe: transcribeHandler,
  'crons-list': cronsListHandler,
  'crons-toggle': cronsToggleHandler,
  'crons-run-now': cronsRunNowHandler,
  'crons-history': cronsHistoryHandler,
  'config-health': configHealthHandler,
  'payment-issues': paymentIssuesHandler,
  'sales-tax-report': salesTaxReportHandler,
  'drone-license': droneLicenseHandler,
  'tax-deadlines': taxDeadlinesHandler,
  rebuild: rebuildHandler,
  'rebuild-status': rebuildStatusHandler,
  // Builds the Google Maps directions link from Veronika's base to a session
  // address. An action rather than a file of its own because the repo sits at
  // exactly 12 of the 12 top level handlers the Vercel free tier allows, and
  // because the origin it reads is a home address that must never leave the
  // server except in the link itself. See admin/_travel-link.ts.
  'travel-link': travelLinkHandler,
  // Notifications on the admin app (Web Push). See api/_push.ts.
  'push-public-key': pushPublicKeyHandler,
  'push-subscribe': pushSubscribeHandler,
  'push-unsubscribe': pushUnsubscribeHandler,
  'push-prefs-get': pushPrefsGetHandler,
  'push-prefs-set': pushPrefsSetHandler,
  'push-test': pushTestHandler,
  // The Money page (api/_money.ts). Summary for both admins; costs and sync
  // for the super admin.
  'money-summary': moneySummaryHandler,
  'money-costs': moneyCostsHandler,
  'money-sync-now': moneySyncNowHandler,
  // NOT an admin action: the Google Ads Script posts here with x-ads-token
  // (ADS_TOKEN). Every other handler checks the admin password itself; this
  // one checks the token instead, so the dispatcher needs no exception.
  'ads-report': adsReportHandler,
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const raw = req.query.action;
  const action = Array.isArray(raw) ? raw[0] : raw;
  if (!action || !HANDLERS[action]) {
    return res.status(404).json({ success: false, error: 'Not found' });
  }
  return HANDLERS[action](req, res);
}
