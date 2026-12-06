import { pathToFileURL } from 'node:url';
import { loadConfig, loadQuilts, loadState, saveState } from './lib.mjs';

const API = 'https://api.stripe.com/v1';

function encode(params) {
  const body = new URLSearchParams();
  const walk = (prefix, value) => {
    if (value === undefined || value === null) return;
    if (Array.isArray(value)) value.forEach((v, i) => walk(`${prefix}[${i}]`, v));
    else if (typeof value === 'object') Object.entries(value).forEach(([k, v]) => walk(`${prefix}[${k}]`, v));
    else body.append(prefix, String(value));
  };
  Object.entries(params).forEach(([k, v]) => walk(k, v));
  return body;
}

function client(key, fetchImpl) {
  return async (method, route, params) => {
    const res = await fetchImpl(API + route, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: params ? encode(params) : undefined
    });
    const json = await res.json();
    if (!res.ok) {
      const error = new Error(json.error?.message || `Stripe returned ${res.status}`);
      error.status = res.status;
      throw error;
    }
    return json;
  };
}

async function ensureProduct(stripe, quilt, siteUrl) {
  const id = `quilt_${quilt.slug.replace(/-/g, '_')}`;
  const details = {
    name: quilt.name,
    description: quilt.tagline || undefined,
    images: quilt.images.length ? [`${siteUrl}/q/${quilt.slug}/og.jpg`] : undefined,
    metadata: { slug: quilt.slug }
  };
  try {
    await stripe('GET', `/products/${id}`);
    await stripe('POST', `/products/${id}`, { ...details, active: true });
  } catch (error) {
    if (error.status !== 404) throw error;
    await stripe('POST', '/products', { id, ...details });
  }
  return id;
}

async function createLink(stripe, quilt, config, siteUrl, amount) {
  const product = await ensureProduct(stripe, quilt, siteUrl);
  const price = await stripe('POST', '/prices', {
    product,
    currency: config.currency,
    unit_amount: amount
  });
  const returnUrl = `${siteUrl}/thanks/?quilt=${quilt.slug}`;
  const link = await stripe('POST', '/payment_links', {
    line_items: [{ price: price.id, quantity: 1 }],
    restrictions: { completed_sessions: { limit: 1 } },
    inactive_message: config.soldMessage,
    after_completion: { type: 'redirect', redirect: { url: returnUrl } },
    shipping_address_collection: { allowed_countries: config.shipTo },
    metadata: { slug: quilt.slug }
  });
  return { product, price: price.id, link: link.id, url: link.url, amount, returnUrl, active: true };
}

export async function sync({ config, quilts, state, key, siteUrl, fetchImpl = fetch, now = new Date().toISOString() }) {
  const stripe = key ? client(key, fetchImpl) : null;
  const log = [];
  let fatal = false;

  for (const quilt of quilts) {
    if (quilt.status === 'hidden') continue;
    const entry = (state[quilt.slug] ??= {});
    if (!entry.added) entry.added = now;

    try {
      if (quilt.status === 'sold' || entry.soldAt) {
        if (entry.soldAt === undefined) {
          entry.soldAt = now;
          log.push(`${quilt.slug}: marked sold by hand`);
        }
        if (stripe && entry.stripe?.link && entry.stripe.active) {
          await stripe('POST', `/payment_links/${entry.stripe.link}`, { active: false });
          entry.stripe.active = false;
          log.push(`${quilt.slug}: checkout closed`);
        }
        continue;
      }

      if (!stripe) continue;
      if (!quilt.price) {
        log.push(`${quilt.slug}: no price so no checkout was created`);
        continue;
      }

      const amount = Math.round(quilt.price * 100);

      if (!entry.stripe || entry.stripe.amount !== amount) {
        if (entry.stripe?.link) {
          await stripe('POST', `/payment_links/${entry.stripe.link}`, { active: false });
        }
        entry.stripe = await createLink(stripe, quilt, config, siteUrl, amount);
        log.push(`${quilt.slug}: checkout created at ${entry.stripe.url}`);
        continue;
      }

      const link = await stripe('GET', `/payment_links/${entry.stripe.link}`);
      const paid = link.restrictions?.completed_sessions?.count || 0;

      if (paid >= 1) {
        entry.soldAt = now;
        entry.stripe.active = false;
        log.push(`${quilt.slug}: SOLD, moved to the archive`);
        continue;
      }

      if (!link.active) {
        if (entry.stripe.active) log.push(`${quilt.slug}: checkout is switched off in Stripe`);
        entry.stripe.active = false;
        continue;
      }

      entry.stripe.active = true;
      const returnUrl = `${siteUrl}/thanks/?quilt=${quilt.slug}`;
      if (entry.stripe.returnUrl !== returnUrl) {
        await stripe('POST', `/payment_links/${entry.stripe.link}`, {
          after_completion: { type: 'redirect', redirect: { url: returnUrl } }
        });
        entry.stripe.returnUrl = returnUrl;
        log.push(`${quilt.slug}: thank you page address updated`);
      }
    } catch (error) {
      log.push(`${quilt.slug}: ${error.message}`);
      if (error.status === 401 || error.status === 403) fatal = true;
    }
  }

  return { state, log, fatal };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = await loadConfig();
  const quilts = await loadQuilts();
  const state = await loadState();
  const key = (process.env.STRIPE_SECRET_KEY || '').trim();
  const siteUrl = (process.env.SITE_URL || config.url).trim().replace(/\/+$/, '');
  if (!key) console.log('No STRIPE_SECRET_KEY set, so quilts show an enquiry button for now.');
  const result = await sync({ config, quilts, state, key, siteUrl });
  await saveState(result.state);
  result.log.forEach((line) => console.log(line));
  if (result.fatal) {
    console.log('::error::Stripe rejected the key. Check the STRIPE_SECRET_KEY secret and its permissions.');
    process.exitCode = 1;
  }
}
