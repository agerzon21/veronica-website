/**
 * Vercel's functions: one per file directly in api/ without an underscore (api/<name>.ts at /api/<name>).
 * Listed by hand so the server bundle knows them all; functions.test.mjs fails when api/ gains or loses one
 * and this list doesn't follow. Loaded only by server.ts, after it has set the environment.
 */
import * as admin from '../../api/admin.js';
import * as contact from '../../api/contact.js';
import * as cron from '../../api/cron.js';
import * as emailStatus from '../../api/email-status.js';
import * as gallery from '../../api/gallery.js';
import * as inbox from '../../api/inbox.js';
import * as instagramFeed from '../../api/instagram-feed.js';
import * as journal from '../../api/journal.js';
import * as photo from '../../api/photo.js';
import * as portal from '../../api/portal.js';
import * as reviews from '../../api/reviews.js';
import * as subscribe from '../../api/subscribe.js';

import type { VercelRequest, VercelResponse } from '@vercel/node';

export type Fn = { default: (req: VercelRequest, res: VercelResponse) => unknown; config?: { api?: { bodyParser?: boolean } } };

export const FUNCTIONS: Record<string, Fn> = {
  admin, contact, cron, 'email-status': emailStatus, gallery, inbox, 'instagram-feed': instagramFeed, journal, photo, portal, reviews, subscribe,
} as Record<string, Fn>;
