/**
 * Private files (signed contract PDFs): Vercel Blob on Vercel, a folder on a
 * volume on our own server (FILES_DIR, hosting/cloady/server.ts).
 *
 * putPrivate() returns the address to keep in the database. getPrivate() takes
 * one back and answers like @vercel/blob's get(): { statusCode, stream }.
 *
 * Addresses Blob gave out before the move keep working on the volume without
 * touching a row: hosting/cloady/copy-blobs.mjs copies every blob to
 * FILES_DIR/<its pathname>, and getPrivate() reads a Blob address from there by
 * that pathname. New files get a `volume:` address.
 *
 * Underscore-prefixed filename so Vercel does not expose it as an HTTP route.
 */
import { get as blobGet, put as blobPut } from '@vercel/blob';
import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';

export const VOLUME = 'volume:';

/** The folder on the volume, or '' when files live in Vercel Blob. */
export const filesDir = (): string => (process.env.FILES_DIR ?? '').trim();

/** Whether private files can be stored here at all (the sign-contract precheck). */
export const filesReady = (): boolean => !!filesDir() || !!process.env.BLOB_READ_WRITE_TOKEN;

/**
 * The file on the volume for a stored address, or null. Never anything
 * outside FILES_DIR: no `..`, no NUL, no absolute path.
 */
export function volumePath(address: string, dir = filesDir()): string | null {
  if (!dir) return null;
  let key: string;
  try {
    if (address.startsWith(VOLUME)) key = decodeURIComponent(address.slice(VOLUME.length));
    else {
      const u = new URL(address);
      if (u.protocol !== 'https:' || !u.hostname.endsWith('.blob.vercel-storage.com')) return null;
      key = decodeURIComponent(u.pathname.replace(/^\/+/, ''));
    }
  } catch {
    return null;
  }
  if (!key || key.includes('\0') || key.startsWith('/') || key.split(/[\\/]/).some((p) => p === '..' || p === '')) return null;
  const root = resolve(dir), full = resolve(root, key);
  return full.startsWith(root + sep) ? full : null;
}

/**
 * Stores a private file under `pathname` (e.g. "contracts/Contract, Dana Reyes, 2026-01-02.pdf")
 * with a random suffix, as Blob's addRandomSuffix does, and returns its address.
 */
export async function putPrivate(pathname: string, body: Buffer, contentType: string): Promise<string> {
  const dir = filesDir();
  if (!dir) {
    const { url } = await blobPut(pathname, body, { access: 'private', contentType, addRandomSuffix: true });
    return url;
  }
  const ext = extname(pathname);
  const key = `${pathname.slice(0, pathname.length - ext.length)}-${randomBytes(15).toString('base64url')}${ext}`;
  const address = `${VOLUME}${encodeURIComponent(key).replace(/%2F/g, '/')}`;
  const full = volumePath(address, dir);
  if (!full) throw new Error('putPrivate: that name is not allowed');
  await mkdir(dirname(full), { recursive: true });
  // Written next to it first, then renamed: a reader never sees half a file.
  const tmp = `${full}.${process.pid}.part`;
  await writeFile(tmp, body, { mode: 0o600 });
  await rename(tmp, full);
  return address;
}

export type PrivateFile = { statusCode: number; stream: ReadableStream<Uint8Array> | null; size?: number };

/** A stored file as a stream, or null when it can't be read. */
export async function getPrivate(address: string): Promise<PrivateFile | null> {
  const dir = filesDir();
  if (!dir) {
    const b = await blobGet(address, { access: 'private' });
    return b ? { statusCode: b.statusCode, stream: b.stream ?? null } : null;
  }
  const full = volumePath(address, dir);
  if (!full) return { statusCode: 404, stream: null };
  try {
    const s = await stat(full);
    if (!s.isFile()) return { statusCode: 404, stream: null };
    return { statusCode: 200, stream: Readable.toWeb(createReadStream(full)) as ReadableStream<Uint8Array>, size: s.size };
  } catch {
    return { statusCode: 404, stream: null };
  }
}
