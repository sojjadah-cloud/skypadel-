// Lists translation keys used in src/ that are missing from the English locale.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const root = new URL('../src/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
const files = [];
(function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) && files.push(p); } })(root);
const used = new Set();
for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/\bt\(\s*['`]([a-zA-Z0-9_.]+)(?:\.\$\{[^}]+\})?[`']/g)) used.add(m[1]);
const { default: en } = await import(pathToFileURL(process.argv[2]).href);
const has = (o, k) => k.split('.').reduce((a, p) => (a && typeof a === 'object' ? a[p] : undefined), o) !== undefined;
const missing = [...used].filter((k) => !has(en, k) && !has(en, k + '_one') && !k.endsWith('.'));
console.log(missing.length ? missing.sort().join('\n') : 'all keys present');
