#!/usr/bin/env node
/**
 * AlyssaStone.com — link-in-bio server.
 * Zero dependencies (Node 18+). Serves the public site, the 18+ gate, the admin
 * dashboard, and a small JSON API. All content lives in DATA_DIR/config.json.
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');

const PORT = parseInt(process.env.PORT || '3000', 10);
const ROOT = __dirname;
const PUBLIC = ROOT; // flat layout: every site file sits next to server.js
const STATIC_FILES = new Set(['style.css', 'app.js', 'icons.js', 'default-avatar.svg', 'admin.css', 'admin.js']);
function resolveDataDir() {
  const want = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
  try { fs.mkdirSync(path.join(want, 'uploads'), { recursive: true }); fs.accessSync(want, fs.constants.W_OK); return want; }
  catch (e) {
    const fb = path.join(ROOT, 'data');
    console.warn('\n  !! Cannot write to DATA_DIR (' + want + '): ' + e.code + '. Using ' + fb + ' instead.');
    console.warn('  !! Edits will be LOST on restart until a persistent disk is attached at that path.\n');
    fs.mkdirSync(path.join(fb, 'uploads'), { recursive: true });
    return fb;
  }
}
const DATA_DIR = resolveDataDir();
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const STATS_FILE = path.join(DATA_DIR, 'stats.json');
const SECRET_FILE = path.join(DATA_DIR, 'session.key');
const INITIAL_PW_FILE = path.join(DATA_DIR, 'initial-password.txt');

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

/* ------------------------------------------------------------------ defaults */
const DEFAULT_CONFIG = {
  profile: {
    name: 'Alyssa Stone',
    bio: 'Creator • Lifestyle • Fashion ✨\nNew content every week — come say hi 💕',
    avatar: '/default-avatar.svg',
    verified: true,
  },
  theme: {
    primary: '#e8458b',
    primaryDark: '#c92f73',
    soft: '#ffe1ee',
    blush: '#fff4f8',
    text: '#3a1c2d',
    buttonStyle: 'soft', // soft | solid | outline
  },
  seo: {
    title: 'Alyssa Stone — Official Links',
    description: 'All of Alyssa Stone\'s links in one place: socials, shop, and more.',
    ogImage: '',
    url: 'https://alyssastone.com',
  },
  adult: {
    destination: 'https://onlyfans.com/',
    gate: {
      title: 'Adult Content Ahead',
      message:
        'The page you are about to visit contains adult content and is intended only for adults aged 18 or older. By continuing, you confirm that you are at least 18 years old and that viewing adult content is legal where you live.',
      confirmLabel: 'I am 18 or older',
      backLabel: 'Go Back',
      continueLabel: 'Click here to continue',
      browserTip: 'Tip: if the next page is hard to log in to inside this app, tap the ⋯ or share icon and choose “Open in browser” (Safari or Chrome).',
      backUrl: '/',
      footnote: 'This notice is not a substitute for platform age verification, which the destination site may also require.',
    },
  },
  footer: { text: '© Alyssa Stone' },
  analytics: { gaId: '' },
  links: [
    { id: 'adult', kind: 'adult', type: 'onlyfans', title: 'Exclusive Content', subtitle: '', icon: 'money', url: '', visible: true, badge: '' },
    { id: 'l-instagram', kind: 'social', type: 'instagram', title: 'Instagram', icon: 'instagram', url: 'https://instagram.com/', visible: true },
    { id: 'l-tiktok', kind: 'social', type: 'tiktok', title: 'TikTok', icon: 'tiktok', url: 'https://tiktok.com/', visible: true },
    { id: 'l-snapchat', kind: 'social', type: 'snapchat', title: 'Snapchat', icon: 'snapchat', url: 'https://snapchat.com/', visible: true },
    { id: 'l-x', kind: 'social', type: 'x', title: 'X (Twitter)', icon: 'x', url: 'https://x.com/', visible: true },
    { id: 'l-youtube', kind: 'social', type: 'youtube', title: 'YouTube', icon: 'youtube', url: 'https://youtube.com/', visible: true },
    { id: 'l-facebook', kind: 'social', type: 'facebook', title: 'Facebook', icon: 'facebook', url: 'https://facebook.com/', visible: false },
    { id: 'l-threads', kind: 'social', type: 'threads', title: 'Threads', icon: 'threads', url: 'https://threads.net/', visible: false },
    { id: 'l-telegram', kind: 'social', type: 'telegram', title: 'Telegram', icon: 'telegram', url: 'https://t.me/', visible: false },
    { id: 'l-twitch', kind: 'social', type: 'twitch', title: 'Twitch', icon: 'twitch', url: 'https://twitch.tv/', visible: false },
    { id: 'l-discord', kind: 'social', type: 'discord', title: 'Discord', icon: 'discord', url: 'https://discord.gg/', visible: false },
    { id: 'l-amazon', kind: 'social', type: 'amazon', title: 'Amazon Storefront', icon: 'amazon', url: 'https://amazon.com/', visible: false },
    { id: 'l-website', kind: 'social', type: 'website', title: 'Personal Website', icon: 'globe', url: 'https://alyssastone.com', visible: false },
    { id: 'l-email', kind: 'email', type: 'email', title: 'Email Me', icon: 'mail', url: 'mailto:hello@alyssastone.com', visible: false },
    { id: 'l-contact', kind: 'contact', type: 'contact', title: 'Contact', icon: 'chat', url: 'https://alyssastone.com/contact', visible: false },
  ],
};

/* ------------------------------------------------------------------ storage */
function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJSON(file, obj) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2));
  fs.renameSync(tmp, file);
}

let config = readJSON(CONFIG_FILE, null);
if (!config) { config = structuredClone(DEFAULT_CONFIG); writeJSON(CONFIG_FILE, config); }
let stats = readJSON(STATS_FILE, { views: {}, clicks: {} });

let statsDirty = false;
setInterval(() => { if (statsDirty) { statsDirty = false; try { writeJSON(STATS_FILE, stats); } catch {} } }, 5000).unref();
process.on('SIGTERM', () => { try { writeJSON(STATS_FILE, stats); } catch {} process.exit(0); });
process.on('SIGINT', () => { try { writeJSON(STATS_FILE, stats); } catch {} process.exit(0); });

/* ------------------------------------------------------------------ validation */
const str = (v, max, d = '') => (typeof v === 'string' ? v.slice(0, max) : d);
const color = (v, d) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d);
function safeUrl(v, { allowMail = true, allowRelative = false } = {}) {
  v = str(v, 2000).trim();
  if (!v) return '';
  if (allowRelative && v.startsWith('/') && !v.startsWith('//')) return v;
  if (allowMail && /^(mailto|tel):/i.test(v)) return v;
  if (/^https?:\/\//i.test(v)) { try { new URL(v); return v; } catch { return ''; } }
  if (/^[\w.-]+\.[a-z]{2,}(\/|$)/i.test(v)) return 'https://' + v; // "instagram.com/x" -> https
  return '';
}
function safeAsset(v) {
  v = str(v, 2000);
  if (v.startsWith('/uploads/') || v.startsWith('/default-avatar') ) return v;
  return safeUrl(v, { allowMail: false });
}
const KINDS = ['social', 'promo', 'email', 'contact', 'custom', 'adult'];
function sanitizeDate(v) {
  if (!v) return '';
  const t = Date.parse(v);
  return Number.isNaN(t) ? '' : new Date(t).toISOString();
}

function sanitizeConfig(input) {
  const c = input && typeof input === 'object' ? input : {};
  const d = DEFAULT_CONFIG;
  const p = c.profile || {}, t = c.theme || {}, s = c.seo || {}, a = c.adult || {}, g = a.gate || {};
  const out = {
    profile: {
      name: str(p.name, 80, d.profile.name) || d.profile.name,
      bio: str(p.bio, 400),
      avatar: safeAsset(p.avatar) || d.profile.avatar,
      verified: !!p.verified,
    },
    theme: {
      primary: color(t.primary, d.theme.primary),
      primaryDark: color(t.primaryDark, d.theme.primaryDark),
      soft: color(t.soft, d.theme.soft),
      blush: color(t.blush, d.theme.blush),
      text: color(t.text, d.theme.text),
      buttonStyle: ['soft', 'solid', 'outline'].includes(t.buttonStyle) ? t.buttonStyle : 'soft',
    },
    seo: {
      title: str(s.title, 120, d.seo.title),
      description: str(s.description, 300),
      ogImage: safeAsset(s.ogImage),
      url: safeUrl(s.url, { allowMail: false }) || d.seo.url,
    },
    adult: {
      destination: safeUrl(a.destination, { allowMail: false }),
      gate: {
        title: str(g.title, 100, d.adult.gate.title),
        message: str(g.message, 800, d.adult.gate.message),
        confirmLabel: str(g.confirmLabel, 40, d.adult.gate.confirmLabel),
        backLabel: str(g.backLabel, 40, d.adult.gate.backLabel),
        continueLabel: str(g.continueLabel, 40, d.adult.gate.continueLabel) || d.adult.gate.continueLabel,
        browserTip: str(g.browserTip, 300, d.adult.gate.browserTip),
        backUrl: safeUrl(g.backUrl, { allowMail: false, allowRelative: true }) || '/',
        footnote: str(g.footnote, 400),
      },
    },
    footer: { text: str((c.footer || {}).text, 120, d.footer.text) },
    analytics: { gaId: /^[A-Za-z0-9-]{0,30}$/.test((c.analytics || {}).gaId || '') ? (c.analytics || {}).gaId || '' : '' },
    links: [],
  };
  const seen = new Set();
  for (const l of (Array.isArray(c.links) ? c.links : []).slice(0, 100)) {
    if (!l || typeof l !== 'object') continue;
    let id = str(l.id, 40).replace(/[^\w-]/g, '') || 'l-' + crypto.randomBytes(4).toString('hex');
    if (seen.has(id)) id += '-' + crypto.randomBytes(2).toString('hex');
    seen.add(id);
    const kind = KINDS.includes(l.kind) ? l.kind : 'custom';
    out.links.push({
      id, kind,
      type: str(l.type, 30).replace(/[^\w-]/g, '') || 'custom',
      title: str(l.title, 80, 'Link'),
      subtitle: str(l.subtitle, 100),
      icon: str(l.icon, 30).replace(/[^\w-]/g, '') || 'link',
      url: kind === 'adult' ? '' : safeUrl(l.url),
      visible: l.visible !== false,
      badge: str(l.badge, 16),
      startsAt: sanitizeDate(l.startsAt),
      expiresAt: sanitizeDate(l.expiresAt),
    });
  }
  return out;
}
config = sanitizeConfig(config);

/** What the public sees: hidden/expired links removed, adult destination never exposed. */
function publicConfig(cfg, { preview = false } = {}) {
  const now = Date.now();
  const links = cfg.links.filter((l) => {
    if (preview) return true;
    if (!l.visible) return false;
    if (l.startsAt && Date.parse(l.startsAt) > now) return false;
    if (l.expiresAt && Date.parse(l.expiresAt) < now) return false;
    if (l.kind !== 'adult' && !l.url) return false;
    if (l.kind === 'adult' && !cfg.adult.destination) return false;
    return true;
  }).map((l) => ({ ...l, url: l.kind === 'adult' ? '/18' : l.url }));
  return { profile: cfg.profile, theme: cfg.theme, seo: cfg.seo, footer: cfg.footer, analytics: cfg.analytics, adult: { gate: cfg.adult.gate }, links };
}

/* ------------------------------------------------------------------ auth */
const secret = (() => {
  try { return fs.readFileSync(SECRET_FILE); } catch {
    const k = crypto.randomBytes(48); fs.writeFileSync(SECRET_FILE, k, { mode: 0o600 }); return k;
  }
})();
function hashPassword(pw, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(pw, salt, 64).toString('hex') };
}
function checkPassword(pw) {
  if (process.env.ADMIN_PASSWORD) {
    const a = crypto.createHash('sha256').update(String(pw)).digest();
    const b = crypto.createHash('sha256').update(process.env.ADMIN_PASSWORD).digest();
    return crypto.timingSafeEqual(a, b);
  }
  const auth = readJSON(AUTH_FILE, null);
  if (!auth) return false;
  const h = crypto.scryptSync(String(pw), auth.salt, 64);
  return crypto.timingSafeEqual(h, Buffer.from(auth.hash, 'hex'));
}
if (!process.env.ADMIN_PASSWORD && !fs.existsSync(AUTH_FILE)) {
  const pw = crypto.randomBytes(9).toString('base64url');
  writeJSON(AUTH_FILE, hashPassword(pw));
  fs.writeFileSync(INITIAL_PW_FILE, pw + '\n', { mode: 0o600 });
  console.log('\n  ┌──────────────────────────────────────────────┐');
  console.log('  │  First run — your admin password is:         │');
  console.log('  │  ' + pw.padEnd(44) + '│');
  console.log('  │  (also saved in data/initial-password.txt)   │');
  console.log('  │  Change it in Admin → Security.              │');
  console.log('  └──────────────────────────────────────────────┘\n');
}
const SESSION_MS = 7 * 24 * 3600 * 1000;
function makeToken() {
  const exp = Date.now() + SESSION_MS;
  const body = exp + '.' + crypto.randomBytes(8).toString('hex');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');
  return body + '.' + sig;
}
function verifyToken(tok) {
  if (!tok) return false;
  const parts = tok.split('.');
  if (parts.length !== 3) return false;
  const body = parts[0] + '.' + parts[1];
  const sig = crypto.createHmac('sha256', secret).update(body).digest('hex');
  if (sig.length !== parts[2].length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(parts[2]))) return false;
  return Number(parts[0]) > Date.now();
}
function cookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
const isAuthed = (req) => verifyToken(cookies(req).as_session);
const failures = new Map(); // ip -> {n, until}
function clientIp(req) { return (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '?'; }

/* ------------------------------------------------------------------ http helpers */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json',
};
const SEC_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'SAMEORIGIN',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};
function send(req, res, status, body, headers = {}) {
  const h = { ...SEC_HEADERS, ...headers };
  const type = h['Content-Type'] || '';
  if (body.length > 1024 && /text|json|javascript|svg/.test(type) && /gzip/.test(req.headers['accept-encoding'] || '')) {
    body = zlib.gzipSync(body); h['Content-Encoding'] = 'gzip'; h['Vary'] = 'Accept-Encoding';
  }
  h['Content-Length'] = Buffer.byteLength(body);
  res.writeHead(status, h);
  res.end(req.method === 'HEAD' ? undefined : body);
}
const json = (req, res, status, obj, headers = {}) => send(req, res, status, JSON.stringify(obj), { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers });
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let n = 0;
    req.on('data', (c) => { n += c.length; if (n > limit) { reject(Object.assign(new Error('Too large'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJSONBody(req, limit = 512 * 1024) {
  if (!/application\/json/.test(req.headers['content-type'] || '')) throw Object.assign(new Error('JSON required'), { status: 415 });
  try { return JSON.parse((await readBody(req, limit)).toString('utf8') || '{}'); } catch (e) { if (e.status) throw e; throw Object.assign(new Error('Bad JSON'), { status: 400 }); }
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function serveFile(req, res, file, cache) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(req, res, 404, 'Not found', { 'Content-Type': 'text/plain' });
    const ext = path.extname(file).toLowerCase();
    fs.readFile(file, (e2, buf) => {
      if (e2) return send(req, res, 500, 'Error', { 'Content-Type': 'text/plain' });
      send(req, res, 200, buf, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache || 'public, max-age=300' });
    });
  });
}

/** Render an HTML page with SEO/Open Graph tags and the boot config injected. */
function renderPage(file, { gate = false } = {}) {
  let html = fs.readFileSync(path.join(PUBLIC, file), 'utf8');
  const s = config.seo, name = config.profile.name;
  const origin = s.url.replace(/\/$/, '');
  const ogImg = s.ogImage ? (s.ogImage.startsWith('/') ? origin + s.ogImage : s.ogImage) : (config.profile.avatar.startsWith('/') ? origin + config.profile.avatar : config.profile.avatar);
  const title = gate ? `Age Verification — ${name}` : s.title;
  const desc = gate ? 'Adult content warning. You must be 18 or older to continue.' : s.description;
  const meta = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(desc)}">`,
    `<meta name="theme-color" content="${esc(config.theme.primary)}">`,
    gate ? '<meta name="robots" content="noindex, nofollow"><meta name="rating" content="adult"><meta name="rating" content="RTA-5042-1996-1400-1577-RTA">' : `<link rel="canonical" href="${esc(origin)}/">`,
    `<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(name)}">`,
    `<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(origin)}/">`,
    gate ? '' : `<meta property="og:image" content="${esc(ogImg)}">`,
    `<meta name="twitter:card" content="${gate ? 'summary' : 'summary_large_image'}"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}">`,
    gate ? '' : `<meta name="twitter:image" content="${esc(ogImg)}">`,
    gate ? '' : `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'ProfilePage', mainEntity: { '@type': 'Person', name, description: config.profile.bio, image: ogImg, url: origin + '/' } }).replace(/</g, '\\u003c')}</script>`,
  ].join('\n  ');
  const boot = `<script>window.__SITE__=${JSON.stringify(publicConfig(config)).replace(/</g, '\\u003c')};</script>`;
  return html.replace('<!--META-->', meta).replace('<!--BOOT-->', boot);
}

/* ------------------------------------------------------------------ routes */
const day = () => new Date().toISOString().slice(0, 10);
function track(kind, key) {
  const bucket = stats[kind];
  bucket[key] = bucket[key] || {};
  bucket[key][day()] = (bucket[key][day()] || 0) + 1;
  statsDirty = true;
}
function statsSummary() {
  const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
  const last7 = (o) => { const cut = new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 10); return Object.entries(o || {}).filter(([d]) => d >= cut).reduce((a, [, n]) => a + n, 0); };
  const today = day();
  const daily = {};
  for (let i = 13; i >= 0; i--) daily[new Date(Date.now() - i * 864e5).toISOString().slice(0, 10)] = 0;
  const pv = stats.views.page || {};
  for (const d in daily) daily[d] = pv[d] || 0;
  return {
    views: { total: sum(pv), today: pv[today] || 0, last7: last7(pv), daily },
    clicks: Object.fromEntries(Object.entries(stats.clicks).map(([id, byDay]) => [id, { total: sum(byDay), today: byDay[today] || 0, last7: last7(byDay) }])),
  };
}

const rateOk = new Map();
function throttle(ip, max = 120) { // light per-minute cap on public tracking endpoints
  const k = ip + ':' + Math.floor(Date.now() / 60000);
  const n = (rateOk.get(k) || 0) + 1; rateOk.set(k, n);
  if (rateOk.size > 5000) rateOk.clear();
  return n <= max;
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  const p = decodeURIComponent(url.pathname);
  const m = req.method;

  /* --- pages --- */
  if ((m === 'GET' || m === 'HEAD') && (p === '/' || p === '/index.html')) {
    if (!url.searchParams.has('preview') && throttle(clientIp(req), 600)) track('views', 'page');
    return send(req, res, 200, renderPage('index.html'), { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
  }
  if ((m === 'GET' || m === 'HEAD') && (p === '/18' || p === '/18/')) {
    return send(req, res, 200, renderPage('18.html', { gate: true }), { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' });
  }
  if (m === 'GET' && p === '/go/adult') {
    // Only visitors who pressed "I am 18 or older" (c=1) are redirected on.
    if (url.searchParams.get('c') !== '1' || !config.adult.destination) { res.writeHead(302, { Location: '/18' }); return res.end(); }
    track('clicks', 'adult-confirmed');
    res.writeHead(302, { Location: config.adult.destination, 'Referrer-Policy': 'no-referrer', 'Cache-Control': 'no-store' });
    return res.end();
  }
  if (m === 'GET' && p === '/robots.txt') {
    const origin = config.seo.url.replace(/\/$/, '');
    return send(req, res, 200, `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\nDisallow: /go/\nDisallow: /18\nSitemap: ${origin}/sitemap.xml\n`, { 'Content-Type': MIME['.txt'] });
  }
  if (m === 'GET' && p === '/sitemap.xml') {
    const origin = config.seo.url.replace(/\/$/, '');
    return send(req, res, 200, `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${esc(origin)}/</loc></url></urlset>`, { 'Content-Type': 'application/xml' });
  }

  /* --- public API --- */
  if (m === 'GET' && p === '/api/site') return json(req, res, 200, publicConfig(config));
  if (m === 'POST' && p === '/api/click') {
    if (!throttle(clientIp(req))) return json(req, res, 429, { ok: false });
    try {
      const b = JSON.parse((await readBody(req, 2048)).toString('utf8') || '{}');
      const id = str(b.id, 40).replace(/[^\w-]/g, '');
      if (id && config.links.some((l) => l.id === id)) track('clicks', id);
    } catch {}
    res.writeHead(204); return res.end();
  }

  /* --- admin auth --- */
  if (m === 'POST' && p === '/api/admin/login') {
    const ip = clientIp(req), f = failures.get(ip);
    if (f && f.n >= 5 && f.until > Date.now()) return json(req, res, 429, { error: 'Too many attempts. Try again in a few minutes.' });
    const b = await readJSONBody(req, 4096);
    if (checkPassword(b.password || '')) {
      failures.delete(ip);
      const secure = (req.headers['x-forwarded-proto'] || '').includes('https') || req.socket.encrypted ? '; Secure' : '';
      return json(req, res, 200, { ok: true }, { 'Set-Cookie': `as_session=${makeToken()}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${secure}` });
    }
    const n = (f && f.until > Date.now() ? f.n : 0) + 1;
    failures.set(ip, { n, until: Date.now() + 15 * 60000 });
    await new Promise((r) => setTimeout(r, 600));
    return json(req, res, 401, { error: 'Incorrect password.' });
  }
  if (m === 'POST' && p === '/api/admin/logout') return json(req, res, 200, { ok: true }, { 'Set-Cookie': 'as_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });

  /* --- admin API (auth required) --- */
  if (p.startsWith('/api/admin/')) {
    if (!isAuthed(req)) return json(req, res, 401, { error: 'Not signed in' });
    if (m === 'GET' && p === '/api/admin/me') return json(req, res, 200, { ok: true, defaultPasswordFile: fs.existsSync(INITIAL_PW_FILE), envPassword: !!process.env.ADMIN_PASSWORD });
    if (m === 'GET' && p === '/api/admin/config') return json(req, res, 200, { config, stats: statsSummary() });
    if (m === 'PUT' && p === '/api/admin/config') {
      const b = await readJSONBody(req);
      config = sanitizeConfig(b.config);
      writeJSON(CONFIG_FILE, config);
      return json(req, res, 200, { ok: true, config });
    }
    if (m === 'POST' && p === '/api/admin/password') {
      if (process.env.ADMIN_PASSWORD) return json(req, res, 400, { error: 'Password is set by the ADMIN_PASSWORD environment variable on your host. Change it there.' });
      const b = await readJSONBody(req, 4096);
      if (!checkPassword(b.current || '')) return json(req, res, 403, { error: 'Current password is incorrect.' });
      const np = String(b.next || '');
      if (np.length < 10) return json(req, res, 400, { error: 'Use at least 10 characters.' });
      writeJSON(AUTH_FILE, hashPassword(np));
      try { fs.unlinkSync(INITIAL_PW_FILE); } catch {}
      return json(req, res, 200, { ok: true });
    }
    if (m === 'POST' && p === '/api/admin/upload') {
      const buf = await readBody(req, 6 * 1024 * 1024);
      let ext = null;
      if (buf.slice(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) ext = 'jpg';
      else if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ext = 'png';
      else if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') ext = 'webp';
      else if (buf.slice(0, 3).toString() === 'GIF') ext = 'gif';
      if (!ext) return json(req, res, 415, { error: 'Please upload a JPG, PNG, WebP or GIF image.' });
      const name = crypto.randomBytes(8).toString('hex') + '.' + ext;
      fs.writeFileSync(path.join(UPLOAD_DIR, name), buf);
      return json(req, res, 200, { url: '/uploads/' + name });
    }
    if (m === 'POST' && p === '/api/admin/reset-stats') { stats = { views: {}, clicks: {} }; writeJSON(STATS_FILE, stats); return json(req, res, 200, { ok: true }); }
    return json(req, res, 404, { error: 'Not found' });
  }

  /* --- admin UI --- */
  if (p === '/admin' || p === '/admin/') return serveFile(req, res, path.join(PUBLIC, 'admin.html'), 'no-cache');

  /* --- uploads & static --- */
  if (m !== 'GET' && m !== 'HEAD') return json(req, res, 405, { error: 'Method not allowed' });
  if (p.startsWith('/uploads/')) {
    const f = path.join(UPLOAD_DIR, path.basename(p));
    return serveFile(req, res, f, 'public, max-age=31536000, immutable');
  }
  const name = p.replace(/^\/(admin\/)?/, '');
  if (!STATIC_FILES.has(name)) return send(req, res, 404, 'Not found', { 'Content-Type': 'text/plain' });
  const f = path.join(PUBLIC, name);
  return serveFile(req, res, f, /\.(js|css)$/.test(f) ? 'public, max-age=300' : 'public, max-age=86400');
}

const server = http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    if (res.headersSent) return res.end();
    json(req, res, e.status || 500, { error: e.status ? e.message : 'Server error' });
    if (!e.status) console.error(e);
  });
});
server.listen(PORT, () => console.log(`AlyssaStone.com running → http://localhost:${PORT}   (admin: /admin)`));
