(function (root) {
  'use strict';
  const urlPattern = /https?:\/\/[^\s<>"\u061c\u200e\u200f\u202a-\u202e]+/gi;
  function cleanUrl(value) {
    return value.replace(/[.,!?،؛:)\]}]+$/g, '');
  }
  function urls(text) {
    return (text.match(urlPattern) || []).map(cleanUrl);
  }
  function isTemu(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password &&
        (url.hostname === 'temu.to' || url.hostname === 'temu.com' || url.hostname.endsWith('.temu.com'));
    } catch { return false; }
  }
  function parse(text) {
    const links = urls(text);
    const link = links.find(isTemu) || links.find(value => !/\.(?:png|jpe?g|webp|gif)(?:[?#]|$)/i.test(value)) || '';
    const normalized = text.replace(/[\u061c\u200e\u200f]/g, '').replace(/[٠-٩]/g, value => '٠١٢٣٤٥٦٧٨٩'.indexOf(value)).replace(/٫/g, '.');
    const price = normalized.match(/(?:([0-9]+(?:\.[0-9]+)?)\s*(?:ر\.?\s?س\.?|SAR|ريال)|(?:ر\.?\s?س\.?|SAR|ريال)\s*([0-9]+(?:\.[0-9]+)?))/i);
    const cleaned = text.replace(urlPattern, '').replace(/رابط المنتج\s*[:：]?\s*/gi, '').trim();
    const lines = cleaned.split(/\r?\n/).map(line => line.trim()).filter(line => line.length > 3);
    return { link, price: price ? (price[1] || price[2]) + ' ر.س' : '', about: cleaned, name: lines[0] || '' };
  }
  function readShare(search) {
    const params = new URLSearchParams(search);
    const title = params.get('title') || '';
    const text = params.get('text') || '';
    const url = params.get('url') || '';
    return [title, text, url && !text.includes(url) ? url : ''].filter(Boolean).join('\n');
  }
  // On a deployment serving the API on a separate origin (e.g. GitHub Pages),
  // configure the public resolver URL using the meta tag in index.html.
  function endpoint(link, base, configured = '') {
    return new URL((configured || 'api/temu-product') + '?url=' + encodeURIComponent(link), base).href;
  }
  const api = { parse, readShare, isTemu, endpoint };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReelsShare = api;
})(typeof window === 'undefined' ? globalThis : window);
