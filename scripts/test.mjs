import assert from 'node:assert/strict';
import { sync } from './sync.mjs';
import { parseQuilt, parseSize, isSold } from './lib.mjs';

function fakeStripe() {
  const db = { products: {}, prices: {}, links: {}, calls: [] };
  let n = 0;
  const fetchImpl = async (url, init) => {
    const route = url.replace('https://api.stripe.com/v1', '');
    const params = Object.fromEntries(new URLSearchParams(init.body || ''));
    db.calls.push({ method: init.method, route, params });
    const reply = (status, json) => ({ ok: status < 400, status, json: async () => json });
    if (init.headers.Authorization !== 'Bearer sk_good') return reply(401, { error: { message: 'Invalid API Key' } });
    let m;
    if ((m = route.match(/^\/products\/(.+)$/))) {
      if (!db.products[m[1]]) return reply(404, { error: { message: 'No such product' } });
      return reply(200, db.products[m[1]]);
    }
    if (route === '/products') {
      db.products[params.id] = { id: params.id, name: params.name };
      return reply(200, db.products[params.id]);
    }
    if (route === '/prices') {
      const id = `price_${++n}`;
      db.prices[id] = { id, unit_amount: Number(params.unit_amount), product: params.product };
      return reply(200, db.prices[id]);
    }
    if (route === '/payment_links') {
      const id = `plink_${++n}`;
      db.links[id] = {
        id,
        url: `https://buy.stripe.com/${id}`,
        active: true,
        params,
        restrictions: { completed_sessions: { limit: Number(params['restrictions[completed_sessions][limit]']), count: 0 } }
      };
      return reply(200, db.links[id]);
    }
    if ((m = route.match(/^\/payment_links\/(.+)$/))) {
      const link = db.links[m[1]];
      if (!link) return reply(404, { error: { message: 'No such link' } });
      if (init.method === 'POST') {
        if (params.active === 'false') link.active = false;
        Object.assign(link.params, params);
      }
      return reply(200, link);
    }
    return reply(400, { error: { message: `Unhandled ${route}` } });
  };
  return { db, fetchImpl };
}

const config = { currency: 'gbp', shipTo: ['GB'], soldMessage: 'Found a home.' };
const quilt = (slug, price, status = 'available') => ({ slug, name: slug, tagline: 't', price, status, images: ['01.png'] });
const siteUrl = 'https://quiltedicons.com';

{
  const state = {};
  const { log } = await sync({ config, quilts: [quilt('a', 100)], state, key: '', siteUrl, now: 'T0' });
  assert.equal(state.a.added, 'T0');
  assert.equal(state.a.stripe, undefined);
  assert.equal(log.length, 0);
}

{
  const { db, fetchImpl } = fakeStripe();
  const state = {};
  const quilts = [quilt('liberty-core', 650), quilt('old-one', 200, 'sold')];

  await sync({ config, quilts, state, key: 'sk_good', siteUrl, fetchImpl, now: 'T1' });
  const s = state['liberty-core'].stripe;
  assert.ok(s.url.startsWith('https://buy.stripe.com/'));
  assert.equal(s.amount, 65000);
  assert.equal(db.links[s.link].params['restrictions[completed_sessions][limit]'], '1');
  assert.equal(db.links[s.link].params['shipping_address_collection[allowed_countries][0]'], 'GB');
  assert.equal(db.links[s.link].params['after_completion[redirect][url]'], 'https://quiltedicons.com/thanks/?quilt=liberty-core');
  assert.equal(db.links[s.link].params.inactive_message, 'Found a home.');
  assert.ok(db.products.quilt_liberty_core);
  assert.equal(state['old-one'].soldAt, 'T1');
  assert.equal(state['old-one'].stripe, undefined);
  assert.equal(isSold(quilts[0], state['liberty-core']), false);

  const linksBefore = Object.keys(db.links).length;
  await sync({ config, quilts, state, key: 'sk_good', siteUrl, fetchImpl, now: 'T2' });
  assert.equal(Object.keys(db.links).length, linksBefore);
  assert.equal(state['liberty-core'].soldAt, undefined);

  db.links[s.link].restrictions.completed_sessions.count = 1;
  db.links[s.link].active = false;
  const sold = await sync({ config, quilts, state, key: 'sk_good', siteUrl, fetchImpl, now: 'T3' });
  assert.equal(state['liberty-core'].soldAt, 'T3');
  assert.equal(state['liberty-core'].stripe.active, false);
  assert.ok(sold.log.some((l) => l.includes('SOLD')));
  assert.equal(isSold(quilts[0], state['liberty-core']), true);

  const callsBefore = db.calls.length;
  await sync({ config, quilts, state, key: 'sk_good', siteUrl, fetchImpl, now: 'T4' });
  assert.equal(state['liberty-core'].soldAt, 'T3');
  assert.equal(db.calls.length, callsBefore);
}

{
  const { db, fetchImpl } = fakeStripe();
  const state = {};
  await sync({ config, quilts: [quilt('b', 300)], state, key: 'sk_good', siteUrl, fetchImpl });
  const first = state.b.stripe.link;
  await sync({ config, quilts: [quilt('b', 350)], state, key: 'sk_good', siteUrl, fetchImpl });
  assert.notEqual(state.b.stripe.link, first);
  assert.equal(db.links[first].active, false);
  assert.equal(state.b.stripe.amount, 35000);

  await sync({ config, quilts: [quilt('b', 350)], state, key: 'sk_good', siteUrl: 'https://example.github.io/quilted-icons', fetchImpl });
  assert.equal(db.links[state.b.stripe.link].params['after_completion[redirect][url]'], 'https://example.github.io/quilted-icons/thanks/?quilt=b');

  await sync({ config, quilts: [quilt('b', 350, 'sold')], state, key: 'sk_good', siteUrl, fetchImpl, now: 'T9' });
  assert.equal(state.b.soldAt, 'T9');
  assert.equal(db.links[state.b.stripe.link].active, false);
}

{
  const { fetchImpl } = fakeStripe();
  const state = {};
  const result = await sync({ config, quilts: [quilt('c', 100)], state, key: 'sk_bad', siteUrl, fetchImpl });
  assert.equal(result.fatal, true);
  assert.equal(state.c.stripe, undefined);
}

{
  const parsed = parseQuilt('Name: Test Quilt\nPrice: £1,250\nStatus: Sold\n\nFirst para\nsame para.\n\nSecond.');
  assert.equal(parsed.fields.name, 'Test Quilt');
  assert.equal(parsed.fields.status, 'Sold');
  assert.deepEqual(parsed.description, ['First para same para.', 'Second.']);
  assert.equal(parseSize('193 x 160 cm').label, '193 x 160 cm (76 x 63 in)');
}

console.log('All checks passed');
