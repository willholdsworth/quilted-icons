import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const STATE_FILE = path.join(ROOT, 'data', 'state.json');

export async function loadConfig() {
  return JSON.parse(await readFile(path.join(ROOT, 'site.config.json'), 'utf8'));
}

export async function loadState() {
  try {
    return JSON.parse(await readFile(STATE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

export async function saveState(state) {
  const sorted = Object.fromEntries(Object.keys(state).sort().map((k) => [k, state[k]]));
  await writeFile(STATE_FILE, JSON.stringify(sorted, null, 2) + '\n');
}

export function parseQuilt(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const fields = {};
  let i = 0;
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (!line.trim()) {
      if (Object.keys(fields).length) break;
      continue;
    }
    const m = line.match(/^([A-Za-z ]+):\s*(.*)$/);
    if (!m) break;
    fields[m[1].trim().toLowerCase()] = m[2].trim();
  }
  const description = lines
    .slice(i)
    .join('\n')
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return { fields, description };
}

export function parseSize(size) {
  const nums = (size || '').match(/\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 2) return { label: size || '', short: size || '' };
  const [a, b] = nums.map(Number);
  const inch = (n) => Math.round(n / 2.54);
  return {
    label: `${a} x ${b} cm (${inch(a)} x ${inch(b)} in)`,
    short: `${a} x ${b} cm`
  };
}

export async function loadQuilts() {
  const dir = path.join(ROOT, 'quilts');
  const entries = await readdir(dir, { withFileTypes: true });
  const quilts = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || /^[_.]/.test(entry.name)) continue;
    const slug = entry.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const folder = path.join(dir, entry.name);
    let text;
    try {
      text = await readFile(path.join(folder, 'quilt.txt'), 'utf8');
    } catch {
      console.log(`::warning::${entry.name} has no quilt.txt so it was skipped`);
      continue;
    }
    const { fields, description } = parseQuilt(text);
    const images = (await readdir(folder))
      .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
      .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    const price = Number((fields.price || '').replace(/[^0-9.]/g, ''));
    const status = (fields.status || '').toLowerCase();
    quilts.push({
      slug,
      folder,
      name: fields.name || entry.name,
      tagline: fields.tagline || '',
      price: Number.isFinite(price) ? price : 0,
      size: parseSize(fields.size),
      materials: fields.materials || '',
      care: fields.care || '',
      maker: fields.maker || '',
      status: status.startsWith('sold') ? 'sold' : status.startsWith('hid') ? 'hidden' : 'available',
      description,
      images
    });
  }
  return quilts;
}

export function isSold(quilt, entry) {
  return quilt.status === 'sold' || Boolean(entry && entry.soldAt);
}

export function money(amount, currency = 'gbp') {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: currency.toUpperCase(),
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2
  }).format(amount);
}
