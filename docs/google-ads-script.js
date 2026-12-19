/**
 * Vero Photography: Google Ads spend for the Money page in /admin.
 *
 * WHERE: Google Ads (Vero's account), Tools, Bulk actions, Scripts, the blue
 * plus, paste this whole file, Authorize, then set Frequency to Daily.
 *
 * WHAT: once a day it reads each campaign's cost, clicks, impressions and
 * conversions for the last DAYS days and sends them to
 * https://vero.photography/api/admin/ads-report. The site replaces those days
 * with what Google says now (Google keeps correcting recent days for a while).
 * It only READS: nothing in the account is changed, paused or created.
 *
 * SETUP:
 *   1. Replace PASTE_TOKEN below with the value of ADS_TOKEN from Vercel
 *      (Project, Settings, Environment Variables). Never share it.
 *   2. For the very first run set DAYS to 400, press Run once, so every day
 *      since April 2026 is filled in. Then set it back to 14 and save.
 *
 * A failed run shows as failed in Google Ads' script history, with the reason.
 */

var TOKEN = 'PASTE_TOKEN';
// 14 for the daily run. 400 once, to fill in the history (the site takes at most 400).
var DAYS = 14;
var URL = 'https://vero.photography/api/admin/ads-report';

function main() {
  var tz = AdsApp.currentAccount().getTimeZone();
  var day = function (n) { return Utilities.formatDate(new Date(Date.now() - n * 864e5), tz, 'yyyy-MM-dd'); };
  // DAYS days, today included.
  var from = day(DAYS - 1), to = day(0), rows = [];

  var it = AdsApp.search(
    'SELECT segments.date, campaign.id, campaign.name, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions ' +
    "FROM campaign WHERE segments.date BETWEEN '" + from + "' AND '" + to + "'"
  );
  while (it.hasNext()) {
    var r = it.next(), m = r.metrics || {};
    rows.push({
      day: r.segments.date,
      campaign_id: String(r.campaign.id),
      campaign: r.campaign.name || '',
      cost_micros: Number(m.costMicros) || 0,
      clicks: Number(m.clicks) || 0,
      impressions: Number(m.impressions) || 0,
      conversions: Number(m.conversions) || 0
    });
  }

  var res = UrlFetchApp.fetch(URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { 'x-ads-token': TOKEN },
    payload: JSON.stringify({ from: from, to: to, rows: rows }),
    muteHttpExceptions: true
  });
  var code = res.getResponseCode();
  Logger.log('Sent ' + rows.length + ' rows for ' + from + ' to ' + to + ': ' + code);
  if (code !== 200) throw new Error('The site did not take the numbers (' + code + '): ' + res.getContentText().slice(0, 200));
}
