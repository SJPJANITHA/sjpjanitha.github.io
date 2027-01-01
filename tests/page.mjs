// Checks that the page's own safety rules still match the page: node tests/page.mjs
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../', import.meta.url), read = f => readFileSync(new URL(f, root), 'utf8'), html = read('index.html');
let bad = 0; const ok = (good, what) => { if (!good) bad++; console.log(good ? 'ok  ' : 'FAIL', what); };
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]), rule = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
for (const s of inline) ok(rule.includes(createHash('sha256').update(s).digest('base64')), 'the security rule allows the small script');
ok(!/\son\w+=|\sstyle=/.test(html), 'no code or styles inside tags');
const marks = [...(html + read('dive.js')).matchAll(/\.(?:js|css|webp)\?v=(\d+)/g)].map(m => m[1]);
ok(marks.length === 7 && new Set(marks).size === 1, `all 7 version numbers agree (${marks})`);
const files = [...html.matchAll(/(?:src|href)="([^":#]+)"|srcset="([^"]+)"/g)].flatMap(m => m[1] ? [m[1]] : m[2].split(',').map(s => s.trim().split(' ')[0]));
for (const f of files) ok(existsSync(new URL(f.split('?')[0], root)), f);
console.log(bad ? `${bad} failed` : 'all good'); process.exit(bad ? 1 : 0);
