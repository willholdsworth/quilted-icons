import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ORIGIN = 'https://quiltedicons.nicepage.io';
const OUT = 'original-site';
const seenPages = new Set();
const queue = [ORIGIN + '/'];
const assets = new Set();
const styles = new Set();

const abs = (u, base) => {
  try { return new URL(u.replace(/&amp;/g, '&'), base).href; } catch { return null; }
};

const collect = (text, base) => {
  const re = /(?:https?:)?\/\/[^\s"'()<>]+?\.(?:png|jpe?g|webp|svg|gif|avif|ico|woff2?)(?:\?[^\s"'()<>]*)?|(?:\.{0,2}\/)?(?:[\w%.-]+\/)*[\w%.@-]+\.(?:png|jpe?g|webp|svg|gif|avif|ico)/gi;
  for (const m of text.match(re) || []) {
    const u = abs(m.startsWith('//') ? 'https:' + m : m, base);
    if (u) assets.add(u);
  }
};

while (queue.length) {
  const url = queue.shift();
  const key = url.split('#')[0];
  if (seenPages.has(key)) continue;
  seenPages.add(key);
  const res = await fetch(key);
  if (!res.ok) continue;
  const html = await res.text();
  const name = (new URL(key).pathname.replace(/^\//, '') || 'index.html');
  await mkdir(path.join(OUT, 'pages'), { recursive: true });
  await writeFile(path.join(OUT, 'pages', name.replace(/\//g, '_')), html);
  collect(html, key);
  for (const m of html.matchAll(/href="([^"]+)"/g)) {
    const u = abs(m[1], key);
    if (!u) continue;
    if (/\.css(\?|$)/i.test(u)) styles.add(u);
    else if (u.startsWith(ORIGIN) && /\.html?(#|\?|$)/i.test(u)) queue.push(u);
  }
}

for (const s of styles) {
  const res = await fetch(s);
  if (!res.ok) continue;
  const css = await res.text();
  await mkdir(path.join(OUT, 'css'), { recursive: true });
  await writeFile(path.join(OUT, 'css', path.basename(new URL(s).pathname)), css);
  if (!/nicepage\.css/i.test(s)) collect(css, s);
}

const manifest = [];
const used = new Set();
for (const a of assets) {
  try {
    const res = await fetch(a);
    if (!res.ok) continue;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 200) continue;
    let base = decodeURIComponent(path.basename(new URL(a).pathname));
    while (used.has(base)) base = '_' + base;
    used.add(base);
    const dir = /\.woff2?$/i.test(base) ? 'fonts' : 'images';
    await mkdir(path.join(OUT, dir), { recursive: true });
    await writeFile(path.join(OUT, dir, base), buf);
    manifest.push({ url: a, file: `${dir}/${base}`, bytes: buf.length });
  } catch {}
}
await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify({ pages: [...seenPages], styles: [...styles], assets: manifest }, null, 2));
console.log(`pages ${seenPages.size} styles ${styles.size} assets ${manifest.length}`);
