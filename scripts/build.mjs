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
const LINEN = '#f7f3ed';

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

const stitch = '<svg class="stitch" aria-hidden="true"><rect width="100%" height="100%"/></svg>';
const seam = '<svg class="seam" aria-hidden="true"><line x1="0" y1="1" x2="100%" y2="1"/></svg>';
const heroLines = [
  'M-60 610 C 220 500 430 700 720 590 S 1110 370 1500 470',
  'M-60 668 C 230 560 450 756 744 646 S 1124 430 1500 528',
  'M-60 726 C 240 620 470 812 768 702 S 1138 490 1500 586',
  'M1500 96 C 1240 20 880 80 800 330 S 980 790 1290 760 S 1500 610 1530 570',
  'M1500 176 C 1270 106 960 156 890 344 S 1030 704 1280 684 S 1480 566 1510 526',
  'M60 96 C 210 60 330 138 480 102'
];
const threads = `<svg class="threads" viewBox="0 0 1440 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs><mask id="sew" maskUnits="userSpaceOnUse" x="-80" y="-40" width="1640" height="900">
    ${heroLines.map((d, i) => `<path class="thread-draw" d="${d}" pathLength="1" style="animation-delay:${(0.6 + i * 1.1).toFixed(1)}s"/>`).join('\n    ')}
  </mask></defs>
  <g mask="url(#sew)">
    ${heroLines.map((d) => `<path class="thread-line" d="${d}"/>`).join('\n    ')}
  </g>
</svg>`;
const echoLines = ['M-6 58 C 22 28 52 73 106 33', 'M-6 70 C 25 40 55 85 106 45', 'M-6 82 C 28 52 58 97 106 57'];
const echo = '<svg class="echo" viewBox="0 0 100 100" aria-hidden="true">' + echoLines.map((d) => `<path class="thread-line" d="${d}"/>`).join('') + '</svg>';

const img = (q, n, sizes, { cls = '', eager = false, alt } = {}) =>
  `<img${cls ? ` class="${cls}"` : ''} src="${url(`/q/${q.slug}/${n}-720.webp`)}" srcset="${url(`/q/${q.slug}/${n}-720.webp`)} 720w, ${url(`/q/${q.slug}/${n}-1440.webp`)} 1440w" sizes="${sizes}" width="1440" height="1440" alt="${esc(alt ?? `${q.name} quilt`)}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'} decoding="async">`;

const quiltUrl = (q) => url(`/quilts/${q.slug}/`);

const card = (q) => {
  const last = q.pics[q.pics.length - 1];
  return `<a class="card" href="${quiltUrl(q)}">
  <div class="card-frame">${stitch}
    ${q.pics[0] ? img(q, q.pics[0], '(min-width: 900px) 45vw, 92vw', { cls: 'card-main' }) : ''}
    ${q.pics.length > 1 ? img(q, last, '(min-width: 900px) 45vw, 92vw', { cls: 'card-alt', alt: '' }) : ''}
  </div>
  <div class="card-info">
    <h3>${esc(q.name)}</h3>
    <p class="card-tag">${esc(q.tagline)}</p>
    <p class="card-meta"><span class="card-price">${q.sold ? 'Found a home' : esc(q.priceLabel)}</span><span>${esc(q.size.short)}</span></p>
  </div>
</a>`;
};

const nav = [
  ['/', 'Quilts', 'quilts'],
  ['/found-homes/', 'Found homes', 'homes'],
  ['/about/', 'About', 'about'],
  ['/contact/', 'Contact', 'contact']
];

const layout = ({ title, description, route, image, body, current = '', cls = '' }) => `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${full(route)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(config.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${full(route)}">
${image ? `<meta property="og:image" content="${full(image)}">\n<meta name="twitter:card" content="summary_large_image">` : ''}
<meta name="theme-color" content="${LINEN}">
<link rel="icon" href="${url('/assets/img/favicon.svg')}" type="image/svg+xml">
<link rel="preload" href="${url('/assets/fonts/bodoni-moda.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${url('/assets/fonts/jost.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${url('/assets/style.css')}?v=${stamp}">
</head>
<body${cls ? ` class="${cls}"` : ''}>
<a class="skip" href="#main">Skip to content</a>
<header class="masthead">
  <a class="brand" href="${url('/')}" aria-label="${esc(config.name)} home">${mark}${wordmark}</a>
  <nav class="nav" aria-label="Main">
    ${nav.map(([href, label, key]) => `<a href="${url(href)}"${key === current ? ' aria-current="page"' : ''}>${label}</a>`).join('\n    ')}
  </nav>
</header>
<main id="main">
${body}
</main>
<footer class="footer">
  <div class="footer-brand">${mark}${wordmark}</div>
  <p class="footer-line">${esc(config.strapline)}</p>
  <nav class="footer-nav" aria-label="Footer">
    <a href="${url('/about/')}">About</a>
    <a href="${url('/contact/')}#faq">Shipping and returns</a>
    <a href="${url('/contact/')}">Contact</a>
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

const promise = `<section class="promise" aria-label="Good to know">
  <div><h3>Made once</h3><p>Every quilt is a one off and will never be replicated.</p></div>
  <div><h3>Free UK delivery</h3><p>Sent the next working day by Royal Mail, with tracking.</p></div>
  <div><h3>14 day returns</h3><p>Change your mind and we refund you in full.</p></div>
</section>`;

const hero = available[0] || homes[0];
const count = available.length;
const homeBody = `<section class="hero">
  ${threads}
  <div class="hero-copy">
    <h1>Milestones made memorable</h1>
    <p>${esc(config.strapline)}.</p>
    <a class="btn" href="${count ? '#quilts' : url('/found-homes/')}">${count ? 'See available quilts' : 'See found homes'}</a>
  </div>
  ${hero && hero.pics[0] ? `<a class="hero-piece" href="${quiltUrl(hero)}">
    ${img(hero, hero.pics[0], '(min-width: 900px) 48vw, 90vw', { eager: true })}
    <span class="label">${esc(hero.name)}${hero.sold ? '' : `<b>${esc(hero.priceLabel)}</b>`}</span>
  </a>` : ''}
</section>
<section class="shelf" id="quilts">
  <header class="shelf-head">
    <h2>Available now</h2>
    <p>${count ? `${count} ${count === 1 ? 'quilt' : 'quilts'} looking for a home` : 'Every quilt has found a home'}</p>
  </header>
  ${count ? `<div class="cards${count === 1 ? ' cards-solo' : ''}">
${available.map(card).join('\n')}
  </div>` : `<p class="empty">New quilts are listed as soon as they are finished. <a href="${url('/found-homes/')}">See the ones that have gone</a>.</p>`}
</section>
${homes.length ? `<section class="teaser">
  <header class="shelf-head">
    <h2>Found homes</h2>
    <p>Made once, loved for good</p>
  </header>
  <div class="teaser-row">
${homes.slice(0, 4).map((q) => `    <a class="teaser-item" href="${quiltUrl(q)}">${q.pics[0] ? img(q, q.pics[0], '(min-width: 900px) 22vw, 45vw') : ''}<span>${esc(q.name)}</span></a>`).join('\n')}
  </div>
  <a class="btn btn-line" href="${url('/found-homes/')}">See all ${homes.length} found homes</a>
</section>` : ''}
${promise}`;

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
  const others = available.filter((o) => o.slug !== q.slug).slice(0, 2);
  const enquire = `mailto:${config.email}?subject=${encodeURIComponent(q.name)}`;
  const action = q.sold
    ? `<p class="piece-gone">This quilt has found a home${q.soldAt ? ` in ${monthYear(q.soldAt)}` : ''}.</p>
      <a class="btn btn-line" href="${url('/')}#quilts">See available quilts</a>`
    : `<p class="piece-price">${esc(q.priceLabel)}</p>
      <a class="btn" href="${q.buyUrl ? esc(q.buyUrl) : enquire}">${q.buyUrl ? 'Buy this quilt' : 'Enquire to buy'}</a>
      <p class="piece-note">Only one exists. Free UK delivery and 14 day returns.</p>`;
  const specs = [
    ['Size', q.size.label],
    ['Materials', q.materials],
    ['Care', q.care],
    ['Maker', q.maker]
  ].filter(([, v]) => v);
  const body = `<article class="piece">
  <div class="gallery">
    <div class="gallery-stage">${stitch}
      ${q.pics[0] ? img(q, q.pics[0], '(min-width: 900px) 52vw, 94vw', { eager: true, cls: 'gallery-main' }) : ''}
    </div>
    ${q.pics.length > 1 ? `<div class="gallery-thumbs">
${q.pics.map((n, i) => `      <button type="button" class="thumb" data-n="${n}" aria-label="Photo ${i + 1} of ${q.pics.length}"${i === 0 ? ' aria-current="true"' : ''}><img src="${url(`/q/${q.slug}/${n}-720.webp`)}" alt="" width="720" height="720" loading="lazy"></button>`).join('\n')}
    </div>` : ''}
  </div>
  <div class="piece-info">
    <span class="label">${q.sold ? 'Found a home' : 'One of one'}</span>
    <h1>${esc(q.name)}</h1>
    <p class="piece-tag">${esc(q.tagline)}</p>
    <div class="piece-action">
      ${action}
    </div>
    ${seam}
    <div class="piece-story">
${q.description.map((p) => `      <p>${esc(p)}</p>`).join('\n')}
    </div>
    <dl class="specs">
${specs.map(([k, v]) => `      <div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('\n')}
    </dl>
  </div>
</article>
<section class="support">
  <img src="${url('/assets/img/maker.webp')}" alt="A quilter hand stitching a patchwork quilt" width="1400" height="933" loading="lazy">
  <div>
    <h2>A thoughtful gift that supports the artist</h2>
    <p>We source one off pieces from talented quilters around England and share the proceeds with each maker, so they can keep enjoying their craft.</p>
    <a class="btn btn-line" href="${url('/about/')}">About us</a>
  </div>
</section>
${others.length ? `<section class="shelf">
  <header class="shelf-head"><h2>${q.sold ? 'Available now' : 'Also available'}</h2></header>
  <div class="cards${others.length === 1 ? ' cards-solo' : ''}">
${others.map(card).join('\n')}
  </div>
</section>` : ''}`;
  await write(`/quilts/${q.slug}/`, layout({
    title: `${q.name} | ${config.name}`,
    description: q.tagline || q.description[0] || config.strapline,
    route: `/quilts/${q.slug}/`,
    image: q.pics.length ? `/q/${q.slug}/og.jpg` : '',
    body,
    current: q.sold ? 'homes' : 'quilts'
  }));
}

const tones = ['sand', 'paper', 'cream', 'taupe', 'paper', 'sand', 'cream', 'paper', 'taupe', 'sand'];
const tile = (q, i, big, right) => {
  const n = big ? q.pics[q.pics.length - 1] : q.pics[0];
  return `<a class="tile tile-${tones[i % tones.length]}${big ? ' tile-big' : ''}${big && right ? ' tile-right' : ''}" href="${quiltUrl(q)}">
    ${n ? img(q, n, big ? '(min-width: 900px) 50vw, 100vw' : '(min-width: 900px) 25vw, 50vw', { cls: big ? 'tile-swatch' : '' }) : ''}
    <span class="tile-name">${esc(q.name)}</span>
    <span class="label">Found a home${q.soldAt ? ` ${monthYear(q.soldAt)}` : ''}</span>
  </a>`;
};
const tiles = [];
let cells = 0;
homes.forEach((q, i) => {
  const group = Math.floor(i / 5);
  const big = i % 5 === 0 && homes.length - group * 5 >= 5;
  tiles.push(tile(q, i, big, group % 2 === 1));
  cells += big ? 4 : 1;
});
const gap = (4 - (cells % 4)) % 4;
for (let i = 0; i < gap; i++) {
  const last = i === gap - 1;
  const keep = cells % 2 === 1 && last ? ' filler-keep' : '';
  tiles.push(last
    ? `<a class="tile filler filler-next${keep}" href="${url('/')}#quilts">${echo}<span class="tile-name">${count ? 'The next one could be yours' : 'New quilts coming soon'}</span></a>`
    : `<span class="tile filler${keep}">${echo}</span>`);
}

await write('/found-homes/', layout({
  title: `Found homes | ${config.name}`,
  description: 'An inspiration board of one of a kind quilts that have already found a home.',
  route: '/found-homes/',
  image: homes[0] ? `/q/${homes[0].slug}/og.jpg` : '',
  current: 'homes',
  body: `<section class="page-head">
  <h1>Found homes</h1>
  <p>Each quilt is made once and never repeated. These ones are already loved.</p>
</section>
${homes.length ? `<div class="board">
  ${tiles.join('\n  ')}
</div>` : `<p class="empty">Nothing here yet. <a href="${url('/')}#quilts">See what is available</a>.</p>`}
${promise}`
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
    <a class="btn" href="${url('/')}#quilts">See available quilts</a>
  </div>
</section>
<section class="split split-flip split-taupe">
  <div class="split-photo"><img src="${url('/assets/img/maker.webp')}" alt="A quilter hand stitching a patchwork quilt" width="1400" height="933" loading="lazy"></div>
  <div class="split-copy">
    <h2>Giving talented quilters a platform to share their creations</h2>
    <p>Many talented quilters love the process of crafting beautiful pieces, but once a quilt is finished they have no means of setting up an online store to sell it.</p>
    <p>Quilted Icons gives those artists a platform to share their bespoke pieces with you, and shares the proceeds with each maker.</p>
  </div>
</section>
${promise}`
}));

const faqs = [
  ['Why can each quilt only be bought once?', 'Each quilt is a one off piece, so it can only ever be sold once. Purchases are first come, first served, and a quilt moves to Found Homes as soon as it sells.'],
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
  <p>A question about your order, or want to know more about a quilt? We're here to help.</p>
</section>
<section class="contact">
  <form class="form" data-mail="${esc(config.email)}">
    <label>Name<input name="name" autocomplete="name" required></label>
    <label>Order number <span>(if you have one)</span><input name="order"></label>
    <label>Message<textarea name="message" rows="6" required></textarea></label>
    <button class="btn" type="submit">Write email</button>
    <p class="form-note">Opens your email app with the message ready to send, or write to <a href="mailto:${esc(config.email)}">${esc(config.email)}</a>.</p>
  </form>
  <div class="faq" id="faq">
    <h2>FAQ(uilt)s</h2>
${faqs.map(([q, a]) => `    <details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}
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
  <p><span data-thanks-name>Your quilt</span> is officially one of a kind and on its way to a new home. A confirmation email is on its way too, and we'll send tracking as soon as it's posted.</p>
  <a class="btn btn-line" href="${url('/')}">Back to Quilted Icons</a>
</section>`
}));

await write('/404.html', layout({
  title: `Page not found | ${config.name}`,
  description: 'That page could not be found.',
  route: '/404.html',
  body: `<section class="notice">
  ${echo}
  <h1>Dropped stitch</h1>
  <p>That page isn't here. The quilt may have found a home, or the link may be wrong.</p>
  <a class="btn btn-line" href="${url('/')}">See available quilts</a>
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
const routes = ['/', '/found-homes/', '/about/', '/contact/', ...all.map((q) => `/quilts/${q.slug}/`)];
await writeFile(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes.map((r) => `  <url><loc>${full(r)}</loc></url>`).join('\n')}
</urlset>
`);
await writeFile(path.join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${full('/sitemap.xml')}\n`);
await writeFile(path.join(DIST, '.nojekyll'), '');

const files = await readdir(DIST, { recursive: true });
console.log(`Built ${routes.length + 2} pages, ${available.length} available, ${homes.length} found homes, ${files.length} files, for ${siteUrl}`);
