const TRAFFIC68_ENDPOINT = 'https://traffic68.com/api/quicklink/st';

function send(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(payload));
}

function normalizeShortUrl(candidate) {
  let value = String(candidate || '').trim().replace(/&amp;/g, '&');
  if (!value) return '';
  if (value.startsWith('/')) value = `https://traffic68.com${value}`;
  try {
    const url = new URL(value);
    const allowedHost = url.hostname === 'traffic68.com' || url.hostname.endsWith('.traffic68.com');
    if (url.protocol !== 'https:' || !allowedHost || !/^\/vuot-link\/[^/?#]+/.test(url.pathname)) return '';
    return url.href;
  } catch {
    return '';
  }
}

function findShortUrl(value, seen = new Set()) {
  if (typeof value === 'string') {
    const direct = normalizeShortUrl(value);
    if (direct) return direct;
    const match = value.match(/https:\/\/(?:[a-z0-9-]+\.)?traffic68\.com\/vuot-link\/[^\s"'<>\\]+/i);
    return match ? normalizeShortUrl(match[0].replace(/\\\//g, '/')) : '';
  }
  if (!value || typeof value !== 'object' || seen.has(value)) return '';
  seen.add(value);
  const priority = ['shortUrl', 'short_url', 'shortlink', 'short_link', 'url', 'link', 'location', 'redirect'];
  for (const key of priority) {
    if (Object.prototype.hasOwnProperty.call(value, key)) {
      const found = findShortUrl(value[key], seen);
      if (found) return found;
    }
  }
  for (const item of Object.values(value)) {
    const found = findShortUrl(item, seen);
    if (found) return found;
  }
  return '';
}

function parseKeyMap() {
  const raw = process.env.TRAFFIC68_API_KEYS_JSON;
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function resolveApiKey(alias) {
  const keyMap = parseKeyMap();
  const cleanAlias = String(alias || 'default').trim() || 'default';
  const mapped = typeof keyMap[cleanAlias] === 'string' ? keyMap[cleanAlias].trim() : '';
  return mapped || String(process.env.TRAFFIC68_API_KEY || '').trim();
}

function allowedSiteOrigins(req) {
  const values = new Set();
  const configured = String(process.env.PUBLIC_SITE_URL || '').trim();
  if (configured) {
    try { values.add(new URL(configured).origin); } catch {}
  }
  const origin = String(req.headers.origin || '').trim();
  if (origin) {
    try { values.add(new URL(origin).origin); } catch {}
  }
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
  if (host) values.add(`https://${host}`);
  return values;
}

function validateDestination(req, raw) {
  let url;
  try { url = new URL(String(raw || '').trim()); }
  catch { throw new Error('Web đích CAPTCHA không hợp lệ.'); }
  if (url.protocol !== 'https:') throw new Error('Web đích CAPTCHA phải dùng HTTPS.');
  if (url.pathname !== '/captcha.html') throw new Error('Web đích chỉ được phép là /captcha.html.');
  const taskId = url.searchParams.get('task') || '';
  if (!/^T[A-Z0-9_-]{3,40}$/i.test(taskId)) throw new Error('Mã nhiệm vụ trong web đích không hợp lệ.');
  const allowed = allowedSiteOrigins(req);
  if (allowed.size && !allowed.has(url.origin)) throw new Error('Web đích CAPTCHA phải thuộc chính website này.');
  return url.href;
}

module.exports = async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return res.end();
  }
  if (req.method === 'GET') {
    return send(res, 200, {
      ok: true,
      service: 'traffic68-link',
      configured: Boolean(process.env.TRAFFIC68_API_KEY || process.env.TRAFFIC68_API_KEYS_JSON)
    });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return send(res, 405, { ok: false, error: 'Chỉ chấp nhận phương thức POST.' });
  }

  const endpoint = String(req.body?.endpoint || TRAFFIC68_ENDPOINT).trim();
  let parsedEndpoint;
  try { parsedEndpoint = new URL(endpoint); }
  catch { return send(res, 400, { ok: false, error: 'API endpoint không hợp lệ.' }); }
  if (parsedEndpoint.protocol !== 'https:' || parsedEndpoint.hostname !== 'traffic68.com' || parsedEndpoint.pathname.replace(/\/$/, '') !== '/api/quicklink/st') {
    return send(res, 400, { ok: false, error: `Endpoint chỉ được phép là ${TRAFFIC68_ENDPOINT}` });
  }

  const apiKey = resolveApiKey(req.body?.keyAlias);
  if (!apiKey || apiKey.length > 240) {
    return send(res, 500, { ok: false, error: 'Chưa cấu hình TRAFFIC68_API_KEY trên Vercel.' });
  }

  let destination;
  try { destination = validateDestination(req, req.body?.destination); }
  catch (error) { return send(res, 400, { ok: false, error: error.message }); }

  const apiUrl = new URL(TRAFFIC68_ENDPOINT);
  apiUrl.searchParams.set('api', apiKey);
  apiUrl.searchParams.set('url', destination);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  let upstream;
  try {
    upstream = await fetch(apiUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        Accept: 'application/json,text/html;q=0.9,*/*;q=0.8',
        'Cache-Control': 'no-cache',
        'User-Agent': 'Traffic68VercelResolver/2.0'
      }
    });
  } catch (error) {
    clearTimeout(timeout);
    const message = error?.name === 'AbortError' ? 'Traffic68 phản hồi quá chậm.' : 'Không kết nối được Traffic68.';
    return send(res, 502, { ok: false, error: message });
  }
  clearTimeout(timeout);

  const location = upstream.headers.get('location');
  const fromLocation = normalizeShortUrl(location);
  if (fromLocation) return send(res, 200, { ok: true, shortUrl: fromLocation });

  const body = await upstream.text();
  let decoded = null;
  try { decoded = JSON.parse(body); } catch {}
  const found = findShortUrl(decoded) || findShortUrl(body);
  if (found) return send(res, 200, { ok: true, shortUrl: found });

  const suffix = upstream.status >= 400 ? ` HTTP ${upstream.status}.` : '';
  return send(res, 502, {
    ok: false,
    error: `Traffic68 chưa trả về link /vuot-link/. Hãy kiểm tra API key, URL HTTPS và tài khoản Traffic68.${suffix}`
  });
};
