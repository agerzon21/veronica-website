/**
 * Our own server's files: api/ and hosting/cloady/ from TypeScript to plain JavaScript in .server/, one file for each,
 * with the same folders, so every `./x.js` import finds its file. JSON files are copied as they are (api/gallery.ts
 * reads _gallery-statics.json, which boot.sh may write again before the server starts). Nothing is bundled: the
 * packages come from node_modules as they do on Vercel.
 *   node hosting/cloady/build.mjs [out]      (default .server)
 */
import { build } from 'esbuild';
import { cpSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, process.argv[2] ?? '.server');
const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const files = [...walk(join(ROOT, 'api')), ...walk(join(ROOT, 'hosting', 'cloady'))];
// The functions also import files under src/ (data lists, shared rules): every file they reach, found by esbuild itself.
const seen = await build({ entryPoints: [join(ROOT, 'hosting', 'cloady', 'server.ts')], bundle: true, write: false, metafile: true, format: 'esm', platform: 'node', packages: 'external', logLevel: 'silent' });
const inputs = Object.keys(seen.metafile.inputs).map((f) => join(ROOT, f)).filter((f) => !relative(ROOT, f).startsWith('node_modules'));
const reached = inputs.filter((f) => /\.tsx?$/.test(f)), asIs = inputs.filter((f) => !/\.tsx?$/.test(f));
const code = [...new Set([...files.filter((f) => f.endsWith('.ts') && !/\.d\.m?ts$/.test(f)), ...reached])];
rmSync(OUT, { recursive: true, force: true });
await build({ entryPoints: code, outdir: OUT, outbase: ROOT, bundle: false, format: 'esm', platform: 'node', target: 'node22', sourcemap: 'inline', logLevel: 'warning', outExtension: { '.js': '.js' } });
// Plain JavaScript already (api/_pg.mjs): copied as it is. Not the tests or this file.
for (const f of files.filter((x) => x.endsWith('.mjs') && !x.endsWith('.test.mjs') && x !== fileURLToPath(import.meta.url))) cpSync(f, join(OUT, relative(ROOT, f)));
for (const f of new Set([...files.filter((x) => x.endsWith('.json')), ...asIs])) cpSync(f, join(OUT, relative(ROOT, f)));
console.log(`server: ${code.length} files in ${relative(ROOT, OUT)}/`);
