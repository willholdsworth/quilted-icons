import { mkdir, rm, readFile, writeFile, copyFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import sharp from 'sharp';
import { ROOT, loadConfig, loadQuilts, loadState, isSold, money } from './lib.mjs';

const DIST = path.join(ROOT, 'dist');
const config = await loadConfig();
const state = await loadState();
const siteUrl = (process.env.SITE_URL || config.url).trim().replace(/\/+$/, '');
const base = new URL(siteUrl).pathname.replace(/\/+$/, '');
const CREAM = '#efe9e1';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const url = (p) => `${base}${p}`;
const full = (p) => `${siteUrl}${p}`;
const monthYear = (iso) => (iso ? new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(new Date(iso)) : '');

const all = (await loadQuilts())
  .filter((q) => q.status !== 'hidden')
  .map((q) => {
    const entry = state[q.slug] || {};
    const sold = isSold(q, entry);
    const buyUrl = !sold && entry.stripe?.active && entry.stripe.url ? entry.stripe.url : '';
    return { ...q, sold, soldAt: entry.soldAt || '', added: entry.added || '', buyUrl, priceLabel: money(q.price, config.currency) };
  });

const byNewest = (a, b) => (b.added || '').localeCompare(a.added || '') || a.name.localeCompare(b.name);
const available = all.filter((q) => !q.sold).sort(byNewest);
const homes = all
  .filter((q) => q.sold)
  .sort((a, b) => (b.soldAt || '').localeCompare(a.soldAt || '') || byNewest(a, b));

await rm(DIST, { recursive: true, force: true });
await mkdir(path.join(DIST, 'assets', 'fonts'), { recursive: true });
await mkdir(path.join(DIST, 'assets', 'img'), { recursive: true });

for (const q of all) {
  const out = path.join(DIST, 'q', q.slug);
  await mkdir(out, { recursive: true });
  q.pics = [];
  for (const [i, file] of q.images.entries()) {
    const n = String(i + 1).padStart(2, '0');
    const src = path.join(q.folder, file);
    for (const w of [720, 1440]) {
      await sharp(src)
        .resize(w, w, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .webp({ quality: 80, alphaQuality: 90, effort: 4 })
        .toFile(path.join(out, `${n}-${w}.webp`));
    }
    await sharp(src)
      .resize(2400, 2400, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 90, alphaQuality: 95, effort: 4 })
      .toFile(path.join(out, `${n}-full.webp`));
    q.pics.push(n);
  }
  if (q.images.length) {
    const piece = await sharp(path.join(q.folder, q.images[0]))
      .resize(600, 600, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    await sharp({ create: { width: 1200, height: 630, channels: 3, background: CREAM } })
      .composite([{ input: piece, gravity: 'centre' }])
      .jpeg({ quality: 84 })
      .toFile(path.join(out, 'og.jpg'));
  }
}

for (const name of ['jenny-and-dexter', 'maker']) {
  await sharp(path.join(ROOT, 'site', 'img', `${name}.jpg`))
    .resize(1400, 1400, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 78 })
    .toFile(path.join(DIST, 'assets', 'img', `${name}.webp`));
}
const banner = [];
for (const [i, slide] of (config.banner || []).entries()) {
  for (const w of [900, 1800]) {
    await sharp(path.join(ROOT, 'site', 'img', 'banner', slide.image))
      .resize(w, null, { withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(path.join(DIST, 'assets', 'img', `banner-${i + 1}-${w}.webp`));
  }
  banner.push({ ...slide, n: i + 1, quilt: all.find((q) => q.slug === slide.quilt) });
}
await sharp(path.join(ROOT, 'site', 'img', 'box.png'))
  .resize(400, 400, { fit: 'inside', withoutEnlargement: true })
  .webp({ quality: 84, alphaQuality: 92 })
  .toFile(path.join(DIST, 'assets', 'img', 'box.webp'));
await copyFile(path.join(ROOT, 'site', 'img', 'favicon.svg'), path.join(DIST, 'assets', 'img', 'favicon.svg'));

const fonts = [
  ['@fontsource-variable/bodoni-moda/files/bodoni-moda-latin-wght-normal.woff2', 'bodoni-moda.woff2'],
  ['@fontsource-variable/jost/files/jost-latin-wght-normal.woff2', 'jost.woff2'],
  ['@fontsource-variable/jost/files/jost-latin-wght-italic.woff2', 'jost-italic.woff2']
];
for (const [from, to] of fonts) {
  await copyFile(path.join(ROOT, 'node_modules', from), path.join(DIST, 'assets', 'fonts', to));
}

const css = await readFile(path.join(ROOT, 'site', 'style.css'), 'utf8');
const js = await readFile(path.join(ROOT, 'site', 'site.js'), 'utf8');
const stamp = createHash('sha1').update(css + js).digest('hex').slice(0, 8);
await writeFile(path.join(DIST, 'assets', 'style.css'), css);
await writeFile(path.join(DIST, 'assets', 'site.js'), js);

const inlineSvg = async (file) =>
  (await readFile(path.join(ROOT, 'site', 'img', file), 'utf8')).replace(/#111/g, 'currentColor').trim();
const mark = (await inlineSvg('mark.svg')).replace('<svg ', '<svg class="mark" aria-hidden="true" ');
const wordmark = (await inlineSvg('wordmark.svg')).replace('<svg ', '<svg class="wordmark" role="img" aria-label="Quilted Icons" ');

const cornerPath = 'M0 60V0H60 M11.17 60V11.17H60 M0 0L60 60 M60 21.17L50 11.17L11.17 50L21.17 60';
const block = (id, turn = 0) => `<svg class="block block-${turn % 4}" viewBox="-2 -2 58 58" aria-hidden="true"><defs><mask id="${id}" maskUnits="userSpaceOnUse" x="-4" y="-4" width="68" height="68"><path class="block-draw" d="${cornerPath}" pathLength="1"/></mask></defs><path class="block-line" d="${cornerPath}" mask="url(#${id})"/></svg>`;
const trailPaths = ['M0 60V0H60', 'M11.17 60V11.17H60', 'M0 0L60 60', 'M60 21.17L50 11.17L11.17 50L21.17 60'];
const trailLengths = [0.04, 0.09, 0.15, 0.22, 0.3, 0.39, 0.49, 0.6];
const trails = `<svg class="block block-1" viewBox="-2 -2 58 58" aria-hidden="true"><defs>${trailPaths.map((d, k) => `<mask id="trail-${k}" maskUnits="userSpaceOnUse" x="-4" y="-4" width="68" height="68">${trailLengths.map((l) => `<path class="trail" d="${d}" pathLength="1" style="stroke-dasharray:0 ${(0.6 - l).toFixed(2)} ${l} 3;animation-delay:${(k * 4.5).toFixed(1)}s"/>`).join('')}</mask>`).join('')}</defs>${trailPaths.map((d, k) => `<path class="block-line" d="${d}" mask="url(#trail-${k})"/>`).join('')}</svg>`;
const echoLines = ['M-6 58 C 22 28 52 73 106 33', 'M-6 70 C 25 40 55 85 106 45', 'M-6 82 C 28 52 58 97 106 57'];
const echo = '<svg class="echo" viewBox="0 0 100 100" aria-hidden="true">' + echoLines.map((d) => `<path class="thread-line" d="${d}"/>`).join('') + '</svg>';

const img = (q, n, sizes, { cls = '', eager = false, alt } = {}) =>
  `<img${cls ? ` class="${cls}"` : ''} src="${url(`/q/${q.slug}/${n}-720.webp`)}" srcset="${url(`/q/${q.slug}/${n}-720.webp`)} 720w, ${url(`/q/${q.slug}/${n}-1440.webp`)} 1440w" sizes="${sizes}" width="1440" height="1440" alt="${esc(alt ?? `${q.name} quilt`)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;

const quiltUrl = (q) => url(`/quilts/${q.slug}/`);

const nav = [
  ['/', 'Quilts', 'quilts'],
  ['/archive/', 'The archive', 'homes'],
  ['/about/', 'About', 'about'],
  ['/contact/', 'Contact', 'contact']
];

const layout = ({ title, description, route, image, body, current = '', cls = '' }) => `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<script>document.documentElement.classList.add('js')</script>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${full(route)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(config.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${full(route)}">
${image ? `<meta property="og:image" content="${full(image)}">\n<meta name="twitter:card" content="summary_large_image">` : ''}
<meta name="theme-color" content="${CREAM}">
<link rel="icon" href="${url('/assets/img/favicon.svg')}" type="image/svg+xml">
<link rel="preload" href="${url('/assets/fonts/bodoni-moda.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${url('/assets/fonts/jost.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${url('/assets/style.css')}?v=${stamp}">
</head>
<body${cls ? ` class="${cls}"` : ''}>
<a class="skip" href="#main">Skip to content</a>
<header class="masthead">
  <a class="brand" href="${url('/')}" aria-label="${esc(config.name)} home">${mark}${wordmark}</a>
  <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="menu" aria-label="Menu"><span></span><span></span></button>
  <nav class="menu" id="menu" aria-label="Main">
    ${nav.map(([href, label, key]) => `<a href="${url(href)}"${key === current ? ' aria-current="page"' : ''}>${label}</a>`).join('\n    ')}
  </nav>
</header>
<main id="main">
${body}
</main>
<footer class="footer">
  <div class="footer-brand">${mark}${wordmark}</div>
  <nav class="footer-nav" aria-label="Footer">
    <a href="${url('/contact/')}#shipping">Shipping and returns</a>
    <a href="mailto:${esc(config.email)}">${esc(config.email)}</a>
  </nav>
  <p class="footer-small">&copy; ${new Date().getFullYear()} ${esc(config.name)}</p>
</footer>
<script src="${url('/assets/site.js')}?v=${stamp}" defer></script>
</body>
</html>
`;

const write = async (route, html) => {
  const file = route.endsWith('/') ? path.join(DIST, route, 'index.html') : path.join(DIST, route);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, html);
};

const tiles = homes.map((q, i) => {
  const group = Math.floor(i / 5);
  const big = i % 5 === 0 && homes.length - group * 5 >= 5;
  const n = big ? q.pics[q.pics.length - 1] : q.pics[0];
  return `<a class="tile${big ? ' tile-big' : ''}${big && group % 2 === 1 ? ' tile-right' : ''}" href="${quiltUrl(q)}">
    <span class="tile-frame">${n ? img(q, n, big ? '(min-width: 900px) 50vw, 100vw' : '(min-width: 900px) 25vw, 50vw', { cls: big ? 'tile-swatch' : '' }) : ''}</span>
    <span class="tile-name">${esc(q.name)}</span>${q.soldAt ? `
    <span class="tile-date">${monthYear(q.soldAt)}</span>` : ''}
  </a>`;
});

const mixed = [];
{
  const sale = [...available];
  const sold = [...homes];
  const total = sale.length + sold.length;
  const every = sale.length ? total / sale.length : 0;
  for (let i = 0; i < total; i++) {
    const due = sale.length && (!sold.length || i >= Math.floor((available.length - sale.length) * every));
    mixed.push(due ? sale.shift() : sold.shift());
  }
}
const mixTile = (q, i) => `<a class="tile" data-status="${q.sold ? 'sold' : 'sale'}" href="${quiltUrl(q)}">
    <span class="tile-frame">${q.sold ? '' : block(`sew-mix-${q.slug}`, i)}${q.pics[0] ? img(q, q.pics[0], '(min-width: 900px) 30vw, 50vw') : ''}${q.sold ? '<span class="sold">Sold</span>' : ''}</span>
    <span class="tile-name">${esc(q.name)}</span>${q.sold ? '' : `
    <span class="tile-price">${esc(q.priceLabel)}</span>`}
  </a>`;

const hero = available[0] || homes[0];
const count = available.length;
const pieces = banner.filter((slide) => slide.quilt && slide.quilt.pics[0]);
const homeBody = `<div class="hero-lines">${trails}</div>
<section class="hero"${banner.length > 1 ? ' data-banner' : ''}>
  <div class="hero-text">
    <h1>Milestones<br>made memorable</h1>
    <p>${esc(config.strapline).replace('quilts ', 'quilts <br>')}.</p>
  </div>
  <div class="banner">
${banner.map((slide, i) => `    <div class="banner-slide${i === 0 ? ' is-on' : ''}"><img src="${url(`/assets/img/banner-${slide.n}-1800.webp`)}" srcset="${url(`/assets/img/banner-${slide.n}-900.webp`)} 900w, ${url(`/assets/img/banner-${slide.n}-1800.webp`)} 1800w" sizes="(min-width: 900px) 62vw, 160vw" width="1376" height="768" alt="${esc(slide.alt || '')}" style="object-position:${esc(slide.focus || '50% 50%')}"${i === 0 ? ' fetchpriority="high"' : ' loading="lazy"'}></div>`).join('\n')}
    ${banner.length > 1 ? `<div class="banner-dots">${banner.map((slide, i) => `<button type="button" aria-label="Show photo ${i + 1}" aria-pressed="${i === 0}"></button>`).join('')}</div>` : ''}
  </div>
  ${pieces.length ? `<div class="hero-piece">
${banner.map((slide, i) => (slide.quilt && slide.quilt.pics[0] ? `    <a class="banner-piece${i === 0 ? ' is-on' : ''}" href="${quiltUrl(slide.quilt)}" aria-label="${esc(slide.quilt.name)}">${img(slide.quilt, slide.quilt.pics[0], '(min-width: 900px) 27vw, 70vw', { eager: i === 0, alt: '' })}</a>` : '    <span class="banner-piece"></span>')).join('\n')}
  </div>` : ''}
</section>
<section class="shelf" id="quilts">
  <div class="shelf-head">
    <h2>Quilts</h2>
    ${count && homes.length ? `<div class="filter" role="group" aria-label="Show">
      <button type="button" data-show="all" aria-pressed="true">All</button>
      <button type="button" data-show="sale" aria-pressed="false">For sale</button>
      <button type="button" data-show="sold" aria-pressed="false">Sold</button>
    </div>` : ''}
  </div>
  <div class="mix">
  ${mixed.map(mixTile).join('\n  ')}
  </div>
</section>
<section class="blurb">
  <p>Quilted Icons is run by Jenny, with quilts of her own and from local quilters. Each one is made once, by hand, and never repeated.</p>
  <a class="link" href="${url('/about/')}">About us</a>
</section>`;

await write('/', layout({
  title: `${config.name} | ${config.strapline}`,
  description: 'One of a kind quilts handmade in England. Each quilt is made once and never replicated.',
  route: '/',
  image: hero ? `/q/${hero.slug}/og.jpg` : '',
  body: homeBody,
  current: 'quilts',
  cls: 'home'
}));

for (const q of all) {
  const enquire = `mailto:${config.email}?subject=${encodeURIComponent(q.name)}`;
  const action = q.sold
    ? `<p class="piece-gone">Sold${q.soldAt ? ` in ${monthYear(q.soldAt)}` : ''}</p>`
    : `<p class="piece-price">${esc(q.priceLabel)}</p>
      <a class="btn" href="${q.buyUrl ? esc(q.buyUrl) : enquire}">${q.buyUrl ? 'Buy this quilt' : 'Enquire to buy'}</a>
      <p class="piece-note">Free UK delivery. 14 day returns.</p>`;
  const specs = [
    ['Size', q.size.label],
    ['Materials', q.materials],
    ['Care', q.care],
    ['Maker', q.maker]
  ].filter(([, v]) => v);
  const body = `<article class="piece">
  <div class="gallery">
    <div class="gallery-stage">${block('sew-stage', all.indexOf(q))}
      ${q.pics[0] ? img(q, q.pics[0], '(min-width: 900px) 52vw, 94vw', { eager: true, cls: 'gallery-main' }) : ''}
      <button class="zoom-open" type="button" aria-label="View larger"><span></span><span></span></button>
    </div>
    ${q.pics.length > 1 ? `<div class="gallery-thumbs">
${q.pics.map((n, i) => `      <button type="button" class="thumb" data-n="${n}" aria-label="Photo ${i + 1} of ${q.pics.length}"${i === 0 ? ' aria-current="true"' : ''}><img src="${url(`/q/${q.slug}/${n}-720.webp`)}" alt="" width="720" height="720" loading="lazy"></button>`).join('\n')}
    </div>` : ''}
  </div>
  <div class="piece-info">
    <h1>${esc(q.name)}</h1>
    <p class="piece-tag">${esc(q.tagline)}</p>
    <div class="piece-action">
      ${action}
    </div>
    <div class="piece-story">
${q.description.map((p) => `      <p>${esc(p)}</p>`).join('\n')}
    </div>
    <dl class="specs">
${specs.map(([k, v]) => `      <div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('\n')}
    </dl>
  </div>
</article>`;
  await write(`/quilts/${q.slug}/`, layout({
    title: `${q.name} | ${config.name}`,
    description: q.tagline || q.description[0] || config.strapline,
    route: `/quilts/${q.slug}/`,
    image: q.pics.length ? `/q/${q.slug}/og.jpg` : '',
    body,
    current: q.sold ? 'homes' : 'quilts'
  }));
}

await write('/archive/', layout({
  title: `The archive | ${config.name}`,
  description: 'An inspiration board of one of a kind quilts that have already found a home.',
  route: '/archive/',
  image: homes[0] ? `/q/${homes[0].slug}/og.jpg` : '',
  current: 'homes',
  body: `<section class="page-head">
  <h1>The archive</h1>
  <p>Each quilt is made once and never repeated.</p>
</section>
${homes.length ? `<div class="board">
  ${tiles.join('\n  ')}
</div>` : `<p class="empty">Nothing here yet.</p>`}`
}));

await write('/about/', layout({
  title: `About | ${config.name}`,
  description: 'Meet Jenny, Dexter and the quilters behind Quilted Icons.',
  route: '/about/',
  current: 'about',
  body: `<section class="split">
  <div class="split-photo"><img src="${url('/assets/img/jenny-and-dexter.webp')}" alt="Jenny on the sofa with Dexter the cat and a quilt" width="1400" height="1400" fetchpriority="high"></div>
  <div class="split-copy">
    <h1>Hi, I'm Jenny (and Dexter)</h1>
    <p>I grew up seeing the beautiful quilts my mum and her quilters group made, which inspired me to pursue my own quilting career.</p>
    <p>Here you'll find my own creations, as well as hand crafted quilts from local quilters. No two are identical, which makes them a perfect heirloom to mark a milestone like a new baby, a pet, or moving into a new home.</p>
  </div>
</section>
<section class="split split-flip split-taupe">
  <div class="split-photo"><img src="${url('/assets/img/maker.webp')}" alt="A quilter at a sewing machine piecing a patchwork quilt" width="1200" height="896" loading="lazy"></div>
  <div class="split-copy">
    <h2>Giving talented quilters a platform to share their creations</h2>
    <p>Many talented quilters love the process of crafting beautiful pieces, but once a quilt is finished they have no means of setting up an online store to sell it.</p>
    <p>Quilted Icons gives those artists a platform to share their bespoke pieces with you, and shares the proceeds with each maker.</p>
  </div>
</section>`
}));

const faqs = [
  ['Why can each quilt only be bought once?', 'Each quilt is a one off piece, so it can only ever be sold once. Purchases are first come, first served, and a quilt moves to the archive as soon as it sells.'],
  ['How much is shipping?', "UK mainland shipping is free for all orders. We dispatch the next working day via Royal Mail, and you'll receive an email with tracking information once your order is on its way."],
  ['Can you ship internationally?', 'Not at the moment. Until we find a reliable international shipping firm we would rather not risk a bespoke quilt being lost in transit on its way to you.'],
  ['Do you do commissions?', "We've made the choice not to offer commissions at this time. Many of our artists produce their best work when they're free to explore and experiment, so we release quilts as and when they're ready and the artist is proud of them."],
  ['How much does the artist make?', 'We either purchase quilts directly from artists for an upfront cost, or split the proceeds 55% / 45% with the artist after the 14 day returns window has elapsed. Whichever the artist prefers.'],
  ['Can I return my order?', "If you change your mind we offer a full refund for the first 14 days after your order is confirmed. Quilts need to be returned undamaged with their full packaging intact, at the customer's expense."]
];

await write('/contact/', layout({
  title: `Contact | ${config.name}`,
  description: 'Questions about an order or a quilt? Get in touch with Quilted Icons.',
  route: '/contact/',
  current: 'contact',
  body: `<section class="page-head">
  <h1>Get in touch</h1>
  <p>A question about an order or a quilt? We're here to help.</p>
</section>
<section class="contact">
  <form class="form" data-mail="${esc(config.email)}">
    <label>Name<input name="name" autocomplete="name" required></label>
    <label>Order number <span>(if you have one)</span><input name="order"></label>
    <label>Message<textarea name="message" rows="6" required></textarea></label>
    <button class="btn" type="submit">Write email</button>
    <p class="form-note"><a href="mailto:${esc(config.email)}">${esc(config.email)}</a></p>
  </form>
  <div class="faq" id="faq">
    <h2>FAQ(uilt)s</h2>
${faqs.map(([q, a]) => `    <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}
  </div>
</section>
<section class="shipping" id="shipping">
  <div class="shipping-box">
    ${block('sew-box', 3)}
    <img src="${url('/assets/img/box.webp')}" alt="A quilt packed in a Quilted Icons box with a care card on top" width="331" height="400" loading="lazy">
  </div>
  <div class="shipping-copy">
    <h2>Shipping and returns</h2>
    <p>UK mainland delivery is free. Your quilt is boxed with a care card and sent the next working day by Royal Mail, with tracking emailed as it leaves.</p>
    <p>Changed your mind? Return it within 14 days for a full refund.</p>
  </div>
</section>`
}));

await write('/thanks/', layout({
  title: `Thank you | ${config.name}`,
  description: 'Your order is confirmed.',
  route: '/thanks/',
  body: `<section class="notice" data-thanks='${esc(JSON.stringify(Object.fromEntries(all.map((q) => [q.slug, q.name]))))}'>
  ${echo}
  <h1>It's yours</h1>
  <p><span data-thanks-name>Your quilt</span> has found its home. We'll email tracking as soon as it's posted.</p>
  <a class="link" href="${url('/')}">Back to Quilted Icons</a>
</section>`
}));

await write('/404.html', layout({
  title: `Page not found | ${config.name}`,
  description: 'That page could not be found.',
  route: '/404.html',
  body: `<section class="notice">
  ${echo}
  <h1>Dropped stitch</h1>
  <p>That page isn't here.</p>
  <a class="link" href="${url('/')}">See available quilts</a>
</section>`
}));

await writeFile(path.join(DIST, 'quilts.json'), JSON.stringify(all.map((q) => ({
  slug: q.slug,
  name: q.name,
  tagline: q.tagline,
  price: q.sold ? null : q.price,
  sold: q.sold,
  soldAt: q.soldAt || null,
  url: full(`/quilts/${q.slug}/`)
})), null, 2));
const routes = ['/', '/archive/', '/about/', '/contact/', ...all.map((q) => `/quilts/${q.slug}/`)];
await writeFile(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes.map((r) => `  <url><loc>${full(r)}</loc></url>`).join('\n')}
</urlset>
`);
await writeFile(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${full('/sitemap.xml')}\n`);
await writeFile(path.join(DIST, '.nojekyll'), '');

const files = await readdir(DIST, { recursive: true });
console.log(`Built ${routes.length + 2} pages, ${available.length} available, ${homes.length} in the archive, ${files.length} files, for ${siteUrl}`);
