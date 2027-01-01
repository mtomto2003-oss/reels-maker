'use strict';

const ALLOWED_ORIGIN = 'https://mtomto2003-oss.github.io';
const MAX_HTML = 4 * 1024 * 1024;
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

function validUrl(input, kind = 'product') {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const h = url.hostname.toLowerCase();
    const allowed = kind === 'image' ? h === 'kwcdn.com' || h.endsWith('.kwcdn.com')
      : h === 'temu.to' || h === 'temu.com' || h.endsWith('.temu.com');
    return allowed ? url : null;
  } catch { return null; }
}

// Extract embedded JSON data, never execute scripts from a remote page.
function objectAfter(text, key) {
  const re = new RegExp('"' + key + '"\\s*:\\s*\\{', 'g');
  const match = re.exec(text);
  if (!match) return null;
  const start = match.index + match[0].length - 1;
  let quote = false, escape = false, depth = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (escape) escape = false;
      else if (c === '\\') escape = true;
      else if (c === '"') quote = false;
    } else if (c === '"') quote = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try { return JSON.parse(text.slice(start, i + 1)); } catch { return null; }
    }
  }
  return null;
}
function clean(value, max = 300) {
  return typeof value === 'string' ? value.replace(/[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, max) : '';
}
function parseProduct(html, finalUrl) {
  const expectedId = finalUrl.searchParams.get('goods_id');
  const store = objectAfter(html, 'goodsDetailStore');
  const candidate = store?.goodsDetail;
  // Do not silently select an unrelated item from recommendations.
  const goods = candidate && (!expectedId || String(candidate.goodsId) === expectedId) ? candidate : null;
  const image = validUrl(goods?.goodsImg || goods?.thumbUrl, 'image');
  const poster = validUrl(finalUrl.searchParams.get('g_share_poster_img'), 'image');
  if (!image && !poster) return null;
  return {
    imageUrl: (image || poster).href,
    imageKind: image ? 'product' : 'share-poster',
    name: clean(goods?.goodsName),
    price: clean(goods?.priceInfo?.priceStr || goods?.price, 90),
    productId: goods?.goodsId ? String(goods.goodsId) : expectedId || '',
  };
}
async function fetchProduct(input, fetchImpl = fetch) {
  let target = validUrl(input);
  if (!target) throw Object.assign(new Error('Only HTTPS Temu product links are supported.'), { status: 400 });
  const signal = AbortSignal.timeout(18000);
  for (let i = 0; i <= 5; i++) {
    let res;
    try {
      res = await fetchImpl(target, { redirect: 'manual', signal, headers: {
        'user-agent': UA, 'accept': 'text/html,application/xhtml+xml', 'accept-language': 'ar-SA,ar;q=0.9,en;q=0.7'
      } });
    } catch (error) {
      const fallback = parseProduct('', target);
      if (fallback) return fallback;
      throw error;
    }
    if ([301,302,303,307,308].includes(res.status)) {
      const location = res.headers.get('location');
      await res.body?.cancel();
      let next;
      try { next = location && validUrl(new URL(location, target).href); } catch {}
      if (!next) throw Object.assign(new Error('Temu returned an unsupported redirect.'), { status: 422 });
      target = next;
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      const fallback = parseProduct('', target);
      if (fallback) return fallback;
      throw Object.assign(new Error('Temu did not return a product page.'), { status: 502 });
    }
    if (!(res.headers.get('content-type') || '').toLowerCase().includes('text/html')) {
      await res.body?.cancel();
      throw Object.assign(new Error('The link did not return an HTML product page.'), { status: 422 });
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let size = 0, html = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_HTML) throw Object.assign(new Error('Product page exceeded the size limit.'), { status: 502 });
        html += decoder.decode(value, { stream: true });
      }
      html += decoder.decode();
    } finally { await reader.cancel().catch(() => {}); }
    const data = parseProduct(html, target);
    if (!data) throw Object.assign(new Error('No matching product image was available.'), { status: 422 });
    return data;
  }
  throw Object.assign(new Error('Too many redirects.'), { status: 422 });
}

async function handler(req, res) {
  const origin = req.headers.origin;
  if (origin === ALLOWED_ORIGIN) res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.statusCode = 405;
    return res.end(JSON.stringify({ error: 'Method not allowed.' }));
  }
  const url = new URL(req.url, 'http://localhost').searchParams.get('url') || '';
  try {
    const result = await fetchProduct(url);
    res.statusCode = 200;
    res.end(JSON.stringify(result));
  } catch (error) {
    res.statusCode = error.status || 502;
    res.end(JSON.stringify({ error: error.status ? error.message : 'Temu could not be reached. Try again.' }));
  }
}
module.exports = handler;
module.exports.validUrl = validUrl;
module.exports.parseProduct = parseProduct;
module.exports.fetchProduct = fetchProduct;
