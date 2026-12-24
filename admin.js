(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  var saved = null, draft = null, stats = null, tab = 'links', pv = 'site', meta = {};
  var expanded = {}; // link id -> bool

  var PRESETS = [
    { n: 'Classic Pink', primary: '#e8458b', primaryDark: '#c92f73', soft: '#ffe1ee', blush: '#fff4f8', text: '#3a1c2d' },
    { n: 'Soft Blush', primary: '#f27ca8', primaryDark: '#d95b8a', soft: '#ffe9f1', blush: '#fffafb', text: '#4a2437' },
    { n: 'Hot Pink', primary: '#ff2d87', primaryDark: '#d9126a', soft: '#ffd9ea', blush: '#fff0f7', text: '#35101f' },
    { n: 'Rose Gold', primary: '#c9757f', primaryDark: '#a85560', soft: '#f9e3e1', blush: '#fff7f4', text: '#412329' },
    { n: 'Berry', primary: '#b83280', primaryDark: '#912664', soft: '#f6dcec', blush: '#fdf4f9', text: '#33142a' },
  ];
  var CATALOG = [
    { t: 'instagram', kind: 'social', title: 'Instagram', icon: 'instagram', ph: 'https://instagram.com/yourname' },
    { t: 'tiktok', kind: 'social', title: 'TikTok', icon: 'tiktok', ph: 'https://tiktok.com/@yourname' },
    { t: 'snapchat', kind: 'social', title: 'Snapchat', icon: 'snapchat', ph: 'https://snapchat.com/add/yourname' },
    { t: 'x', kind: 'social', title: 'X (Twitter)', icon: 'x', ph: 'https://x.com/yourname' },
    { t: 'youtube', kind: 'social', title: 'YouTube', icon: 'youtube', ph: 'https://youtube.com/@yourname' },
    { t: 'facebook', kind: 'social', title: 'Facebook', icon: 'facebook', ph: 'https://facebook.com/yourname' },
    { t: 'threads', kind: 'social', title: 'Threads', icon: 'threads', ph: 'https://threads.net/@yourname' },
    { t: 'telegram', kind: 'social', title: 'Telegram', icon: 'telegram', ph: 'https://t.me/yourname' },
    { t: 'twitch', kind: 'social', title: 'Twitch', icon: 'twitch', ph: 'https://twitch.tv/yourname' },
    { t: 'discord', kind: 'social', title: 'Discord', icon: 'discord', ph: 'https://discord.gg/invite' },
    { t: 'amazon', kind: 'social', title: 'Amazon Storefront', icon: 'amazon', ph: 'https://amazon.com/shop/yourname' },
    { t: 'website', kind: 'social', title: 'Personal Website', icon: 'globe', ph: 'https://yourwebsite.com' },
    { t: 'custom', kind: 'custom', title: 'My Link', icon: 'link', ph: 'https://' },
    { t: 'promo', kind: 'promo', title: 'New: Shop my favorites', icon: 'gift', ph: 'https://', badge: 'New' },
    { t: 'temp', kind: 'promo', title: 'Limited-time offer', icon: 'sparkle', ph: 'https://', temp: true },
    { t: 'email', kind: 'email', title: 'Email Me', icon: 'mail', ph: 'mailto:hello@alyssastone.com' },
    { t: 'contact', kind: 'contact', title: 'Contact', icon: 'chat', ph: 'https://alyssastone.com/contact' },
  ];

  /* ---------------- api ---------------- */
  function api(method, url, body, raw) {
    var opt = { method: method, credentials: 'same-origin', headers: {} };
    if (raw) { opt.body = raw; } else if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    return fetch(url, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Request failed'); e.status = r.status; throw e; } return j; });
    });
  }
  function toast(msg, bad) { var t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(t._h); t._h = setTimeout(function () { t.className = 'toast' + (bad ? ' bad' : ''); }, 2600); }
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  var isDirty = function () { return JSON.stringify(saved) !== JSON.stringify(draft); };

  /* ---------------- boot / login ---------------- */
  function boot() {
    api('GET', '/api/admin/me').then(function (m) { meta = m; return load(); }).then(showDash).catch(function () { $('#login').hidden = false; $('#dash').hidden = true; });
  }
  function load() { return api('GET', '/api/admin/config').then(function (r) { saved = r.config; draft = clone(saved); stats = r.stats; }); }
  function showDash() { $('#login').hidden = true; $('#dash').hidden = false; renderPanel(); updateBar(); pushPreview(); }

  $('#loginForm').addEventListener('submit', function (e) {
    e.preventDefault(); $('#loginErr').textContent = '';
    api('POST', '/api/admin/login', { password: $('#pw').value }).then(function () { $('#pw').value = ''; boot(); }).catch(function (err) { $('#loginErr').textContent = err.message; });
  });
  $('#logout').onclick = function () { if (isDirty() && !confirm('You have unpublished changes. Sign out anyway?')) return; api('POST', '/api/admin/logout', {}).then(function () { location.reload(); }); };

  /* ---------------- save / discard ---------------- */
  function updateBar() {
    var d = isDirty();
    $('#save').disabled = !d; $('#discard').disabled = !d; $('#dirty').hidden = !d;
  }
  $('#save').onclick = function () {
    var b = $('#save'); b.disabled = true; b.textContent = 'Publishing…';
    api('PUT', '/api/admin/config', { config: draft }).then(function (r) {
      saved = r.config; draft = clone(saved); toast('Published — your site is updated ✨');
      renderPanel();
    }).catch(function (e) { toast(e.status === 401 ? 'Session expired — please sign in again' : e.message, true); if (e.status === 401) setTimeout(function () { location.reload(); }, 1200); })
      .then(function () { b.textContent = 'Publish changes'; updateBar(); pushPreview(); });
  };
  $('#discard').onclick = function () { if (!confirm('Discard all unpublished changes?')) return; draft = clone(saved); renderPanel(); updateBar(); pushPreview(); };
  window.addEventListener('beforeunload', function (e) { if (saved && isDirty()) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------------- preview ---------------- */
  var pvTimer;
  function previewConfig() {
    var c = clone(draft);
    c.links = c.links.map(function (l) {
      if (l.kind === 'adult') { l.url = '/18'; if (!c.adult.destination) l.visible = false; }
      return l;
    });
    return c;
  }
  function pushPreview() {
    clearTimeout(pvTimer);
    pvTimer = setTimeout(function () {
      if (!draft) return;
      var site = $('#pvSite').contentWindow, gate = $('#pvGate').contentWindow, c = previewConfig();
      try { site.postMessage({ type: 'as-preview', config: c }, location.origin); } catch (e) {}
      try { gate.postMessage({ type: 'as-gate', gate: draft.adult.gate, theme: draft.theme }, location.origin); } catch (e) {}
    }, 60);
  }
  window.addEventListener('message', function (e) { if (e.origin === location.origin && e.data && e.data.type === 'as-ready') pushPreview(); });
  $('#pvSeg').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return; setPv(b.dataset.pv);
  });
  function setPv(v) {
    pv = v; $('#pvSite').hidden = v !== 'site'; $('#pvGate').hidden = v !== 'gate';
    Array.prototype.forEach.call($('#pvSeg').children, function (b) { b.classList.toggle('on', b.dataset.pv === v); });
  }
  function changed() { updateBar(); pushPreview(); }

  /* ---------------- tabs ---------------- */
  $('#tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button'); if (!b) return; tab = b.dataset.tab;
    Array.prototype.forEach.call($('#tabs').children, function (x) { x.classList.toggle('on', x === b); });
    setPv(tab === 'adult' ? 'gate' : 'site'); renderPanel();
  });
  function renderPanel() { ({ links: renderLinks, profile: renderProfile, adult: renderAdult, look: renderLook, seo: renderSeo, security: renderSecurity })[tab](); }

  /* ---------------- links tab ---------------- */
  function toLocal(iso) { if (!iso) return ''; var d = new Date(iso); var p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes()); }
  function fromLocal(v) { return v ? new Date(v).toISOString() : ''; }
  var fmt = function (n) { return (n || 0).toLocaleString(); };

  function renderLinks() {
    var panel = $('#panel'), s = stats || { views: { total: 0, today: 0, last7: 0, daily: {} }, clicks: {} };
    var existing = {}; draft.links.forEach(function (l) { existing[l.type] = true; });
    var opts = CATALOG.map(function (c, i) { return { c: c, i: i }; }).filter(function (o) { return !(o.c.kind === 'social' && existing[o.c.t]); });
    var days = Object.keys(s.views.daily), max = Math.max.apply(null, days.map(function (d) { return s.views.daily[d]; }).concat(1));
    var hasAdult = draft.links.some(function (l) { return l.kind === 'adult'; });
    panel.innerHTML =
      '<div class="stats"><div class="stat"><b>' + fmt(s.views.today) + '</b><span>Visits today</span></div><div class="stat"><b>' + fmt(s.views.last7) + '</b><span>Visits, last 7 days</span></div><div class="stat"><b>' + fmt(s.views.total) + '</b><span>Visits all-time</span></div></div>' +
      '<div class="box"><h2>Your links</h2><p class="hint">Drag <b>⋮⋮</b> (or use ▲ ▼) to reorder. Flip the switch to hide a link without deleting it. Hidden links never appear on your public site.</p></div>' +
      '<div class="addrow"><select id="addSel"><option value="">＋ Add a link…</option>' +
      opts.map(function (o) { return '<option value="' + o.i + '">' + esc(o.c.title) + (o.c.temp ? ' (expires automatically)' : o.c.kind === 'promo' ? ' (promo)' : '') + '</option>'; }).join('') +
      (hasAdult ? '' : '<option value="adult">18+ Exclusive Content (age-gated)</option>') + '</select><button class="btn primary" id="addBtn">Add</button></div>' +
      '<div id="list"></div>';
    var list = $('#list');
    draft.links.forEach(function (l, i) { list.appendChild(linkCard(l, i)); });
    if (!draft.links.length) list.innerHTML = '<div class="empty">No links yet. Add your first one above ✨</div>';
    $('#addBtn').onclick = addLink;
    wireDrag(list);
  }

  function linkCard(l, i) {
    var st = (stats && stats.clicks[l.id]) || { total: 0, last7: 0 };
    var adult = l.kind === 'adult';
    var d = document.createElement('div');
    d.className = 'card' + (adult ? ' adult-card' : '') + (l.visible ? '' : ' hiddenlink'); d.dataset.i = i; d.dataset.id = l.id;
    var live = '';
    if (l.expiresAt) { var exp = Date.parse(l.expiresAt); live = exp < Date.now() ? '<span class="pill">Expired</span>' : '<span class="pill">Ends ' + new Date(exp).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + '</span>'; }
    if (l.startsAt && Date.parse(l.startsAt) > Date.now()) live += '<span class="pill">Scheduled</span>';
    d.innerHTML =
      '<div class="row1"><button class="handle" title="Drag to reorder" aria-label="Drag to reorder">⋮⋮</button>' +
      '<span class="cico">' + window.ICONS.svg(l.icon, { size: 22 }) + '</span>' +
      '<div class="fields"><input type="text" data-f="title" value="' + esc(l.title) + '" placeholder="Button name" aria-label="Button name">' +
      (adult ? '<input type="text" disabled value="Destination is set in the “18+ page” tab" aria-label="Destination">' :
        '<input type="url" data-f="url" value="' + esc(l.url) + '" placeholder="https://…" aria-label="Link URL" inputmode="url" autocapitalize="off">') + '</div>' +
      '<div class="cacts"><button class="ib" data-act="up" title="Move up" aria-label="Move up">▲</button><button class="ib" data-act="down" title="Move down" aria-label="Move down">▼</button>' +
      '<label class="switch" title="Show on site"><input type="checkbox" data-f="visible" ' + (l.visible ? 'checked' : '') + ' aria-label="Show on site"><i></i></label>' +
      '<button class="ib" data-act="more" title="More options" aria-label="More options">⚙</button><button class="ib del" data-act="del" title="Delete" aria-label="Delete">🗑</button></div></div>' +
      '<div class="meta"><span>' + fmt(st.total) + ' clicks</span><span>' + fmt(st.last7) + ' this week</span>' + (adult ? '<span class="pill">18+ gate</span>' : '') + live + '</div>' +
      '<div class="more" ' + (expanded[l.id] ? '' : 'hidden') + '>' + moreHtml(l, adult) + '</div>';
    return d;
  }
  function moreHtml(l, adult) {
    var icons = window.ICONS.names().map(function (n) { return '<button type="button" data-icon="' + n + '" class="' + (l.icon === n ? 'on' : '') + '" title="' + n + '" aria-label="Icon ' + n + '">' + window.ICONS.svg(n, { size: 20 }) + '</button>'; }).join('');
    return '<div class="field"><span class="lbl">Icon</span><div class="icons">' + icons + '</div></div>' +
      '<div class="grid2"><div class="field"><label>Subtitle (optional)</label><input type="text" data-f="subtitle" value="' + esc(l.subtitle) + '" placeholder="e.g. Daily stories"></div>' +
      '<div class="field"><label>Badge (optional)</label><input type="text" data-f="badge" maxlength="16" value="' + esc(l.badge) + '" placeholder="New, Sale, 18+"></div></div>' +
      '<div class="grid2"><div class="field"><label>Show from (optional)</label><input type="datetime-local" data-f="startsAt" value="' + toLocal(l.startsAt) + '"></div>' +
      '<div class="field"><label>Remove automatically on (optional)</label><input type="datetime-local" data-f="expiresAt" value="' + toLocal(l.expiresAt) + '"></div></div>' +
      '<p class="hint" style="margin-top:8px">Use the dates for temporary or promotional links — they appear and disappear on their own.</p>';
  }

  function addLink() {
    var v = $('#addSel').value; if (!v) { toast('Pick a link type first', true); return; }
    var uid = 'l-' + Math.random().toString(36).slice(2, 8), n;
    if (v === 'adult') n = { id: 'adult', kind: 'adult', type: 'onlyfans', title: 'Exclusive Content', subtitle: '', icon: 'money', url: '', visible: true, badge: '', startsAt: '', expiresAt: '' };
    else {
      var c = CATALOG[+v];
      n = { id: uid, kind: c.kind, type: c.t === 'temp' ? 'promo' : c.t, title: c.title, subtitle: '', icon: c.icon, url: '', visible: true, badge: c.badge || '', startsAt: '', expiresAt: c.temp ? new Date(Date.now() + 7 * 864e5).toISOString() : '' };
    }
    draft.links.unshift(n); expanded[n.id] = n.kind !== 'adult'; renderLinks(); changed();
    var first = $('#list .card input[data-f=url]'); if (first) first.focus();
    toast('Added — fill in the URL, then publish');
  }

  var timers = {};
  $('#panel').addEventListener('input', function (e) {
    var t = e.target, f = t.dataset.f;
    var card = t.closest('.card'); if (!card) return handleOther(e);
    if (!f) return;
    var l = draft.links[+card.dataset.i];
    if (t.type === 'checkbox') { l[f] = t.checked; card.classList.toggle('hiddenlink', !t.checked); }
    else if (t.type === 'datetime-local') l[f] = fromLocal(t.value);
    else l[f] = t.value;
    changed();
  });
  $('#panel').addEventListener('click', function (e) {
    var card = e.target.closest('.card'); if (!card) return handleOtherClick(e);
    var i = +card.dataset.i, l = draft.links[i];
    var ic = e.target.closest('[data-icon]');
    if (ic) { l.icon = ic.dataset.icon; renderLinks(); changed(); return; }
    var b = e.target.closest('[data-act]'); if (!b) return;
    var act = b.dataset.act;
    if (act === 'more') { expanded[l.id] = !expanded[l.id]; $('.more', card).hidden = !expanded[l.id]; }
    else if (act === 'del') {
      if (confirm('Delete “' + l.title + '”? You can also just hide it with the switch.')) { draft.links.splice(i, 1); renderLinks(); changed(); }
    } else if (act === 'up' && i > 0) { move(i, i - 1); }
    else if (act === 'down' && i < draft.links.length - 1) { move(i, i + 1); }
  });
  function move(from, to) { var x = draft.links.splice(from, 1)[0]; draft.links.splice(to, 0, x); renderLinks(); changed(); }

  function wireDrag(list) {
    var from = null;
    list.addEventListener('mousedown', function (e) { var h = e.target.closest('.handle'); if (h) h.closest('.card').draggable = true; });
    list.addEventListener('dragstart', function (e) { var c = e.target.closest('.card'); if (!c) return; from = +c.dataset.i; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(from)); } catch (x) {} });
    list.addEventListener('dragend', function (e) { var c = e.target.closest('.card'); if (c) { c.classList.remove('dragging'); c.draggable = false; } Array.prototype.forEach.call(list.children, function (x) { x.classList.remove('over'); }); from = null; });
    list.addEventListener('dragover', function (e) { var c = e.target.closest('.card'); if (!c || from == null) return; e.preventDefault(); Array.prototype.forEach.call(list.children, function (x) { x.classList.toggle('over', x === c && +c.dataset.i !== from); }); });
    list.addEventListener('drop', function (e) { var c = e.target.closest('.card'); if (!c || from == null) return; e.preventDefault(); var to = +c.dataset.i; if (to !== from) move(from, to); });
    // touch fallback: drag the handle on phones/tablets
    var tFrom = null;
    list.addEventListener('touchstart', function (e) { var h = e.target.closest('.handle'); if (h) { tFrom = +h.closest('.card').dataset.i; h.closest('.card').classList.add('dragging'); } }, { passive: true });
    list.addEventListener('touchmove', function (e) {
      if (tFrom == null) return; e.preventDefault();
      var t = e.touches[0], under = document.elementFromPoint(t.clientX, t.clientY), c = under && under.closest('.card');
      Array.prototype.forEach.call(list.children, function (x) { x.classList.toggle('over', x === c && +x.dataset.i !== tFrom); });
    }, { passive: false });
    list.addEventListener('touchend', function (e) {
      if (tFrom == null) return; var t = e.changedTouches[0], under = document.elementFromPoint(t.clientX, t.clientY), c = under && under.closest('.card');
      var f = tFrom; tFrom = null; if (c && +c.dataset.i !== f) move(f, +c.dataset.i); else renderLinks();
    });
  }

  /* ---------------- profile tab ---------------- */
  function renderProfile() {
    var p = draft.profile;
    $('#panel').innerHTML =
      '<div class="box"><h2>Profile photo</h2><div class="avatar-row"><img id="avImg" alt="" src="' + esc(p.avatar) + '"><div><button class="btn ghost" id="avBtn">Upload new photo</button> <input type="file" id="avFile" accept="image/*" hidden>' +
      '<p class="hint" style="margin-top:8px">Square photos look best. Large images are shrunk automatically.</p></div></div></div>' +
      '<div class="box"><h2>Name &amp; bio</h2><div class="field"><label>Display name</label><input type="text" data-p="name" maxlength="80" value="' + esc(p.name) + '"></div>' +
      '<div class="field"><label>Bio</label><textarea data-p="bio" maxlength="400" placeholder="A short line about you…">' + esc(p.bio) + '</textarea><span class="hint">Line breaks and emojis are kept.</span></div>' +
      '<div class="field"><label style="display:flex;align-items:center;gap:10px"><span class="switch"><input type="checkbox" data-p="verified" ' + (p.verified ? 'checked' : '') + '><i></i></span> Show verified-style badge next to my name</label>' +
      '<span class="hint">Purely decorative — it is not a platform verification.</span></div></div>' +
      '<div class="box"><h2>Footer</h2><div class="field"><label>Footer text</label><input type="text" data-ft="1" maxlength="120" value="' + esc(draft.footer.text) + '"></div></div>';
    $('#avBtn').onclick = function () { $('#avFile').click(); };
    $('#avFile').onchange = function () { uploadImage(this.files[0]).then(function (u) { draft.profile.avatar = u; $('#avImg').src = u; changed(); toast('Photo uploaded — publish to make it live'); }).catch(function (e) { toast(e.message, true); }); };
  }
  function uploadImage(file) {
    if (!file) return Promise.reject(new Error('No file chosen'));
    return new Promise(function (resolve, reject) {
      if (file.type === 'image/gif') return resolve(file);
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var max = 900, k = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas');
        cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
        cv.toBlob(function (b) { b ? resolve(b) : reject(new Error('Could not read that image')); }, 'image/jpeg', 0.9);
      };
      img.onerror = function () { reject(new Error('Could not read that image')); }; img.src = url;
    }).then(function (blob) { return api('POST', '/api/admin/upload', undefined, blob); }).then(function (r) { return r.url; });
  }

  /* ---------------- 18+ tab ---------------- */
  function renderAdult() {
    var a = draft.adult, g = a.gate, al = draft.links.filter(function (l) { return l.kind === 'adult'; })[0];
    $('#panel').innerHTML =
      '<div class="warn"><b>How this works:</b> the “18+ Exclusive Content” button sends visitors to your age-check page first. Only people who press <b>' + esc(g.confirmLabel) + '</b> are forwarded. This is a self-confirmation notice, not ID verification — the destination platform enforces its own age checks. Make sure how you promote the link follows each platform’s rules (Instagram, TikTok and Snapchat limit adult promotion).</div>' +
      (al ? '' : '<div class="warn">The 18+ button is not on your links list. Add it from the <b>Links</b> tab → “18+ Exclusive Content”.</div>') +
      '<div class="box"><h2>Destination</h2><div class="field"><label>Where should confirmed adults go?</label><input type="url" data-a="destination" value="' + esc(a.destination) + '" placeholder="https://onlyfans.com/yourname" inputmode="url" autocapitalize="off"><span class="hint">Never shown on the public page. Leave empty to hide the 18+ button entirely.</span></div></div>' +
      '<div class="box"><h2>Age-check page text</h2>' +
      '<div class="field"><label>Heading</label><input type="text" data-g="title" value="' + esc(g.title) + '"></div>' +
      '<div class="field"><label>Message</label><textarea data-g="message" style="min-height:130px">' + esc(g.message) + '</textarea></div>' +
      '<div class="grid2"><div class="field"><label>Confirm button</label><input type="text" data-g="confirmLabel" value="' + esc(g.confirmLabel) + '"></div><div class="field"><label>Back button</label><input type="text" data-g="backLabel" value="' + esc(g.backLabel) + '"></div></div>' +
      '<div class="field"><label>“Click here” button (shown after they confirm)</label><input type="text" data-g="continueLabel" value="' + esc(g.continueLabel) + '"></div>' +
      '<div class="field"><label>Tip for in-app browsers (Instagram, TikTok, Snapchat)</label><textarea data-g="browserTip">' + esc(g.browserTip) + '</textarea></div>' +
      '<div class="field"><label>“Go Back” goes to</label><input type="text" data-g="backUrl" value="' + esc(g.backUrl) + '" placeholder="/"></div>' +
      '<div class="field"><label>Small print (optional)</label><textarea data-g="footnote">' + esc(g.footnote) + '</textarea></div></div>';
  }

  /* ---------------- appearance ---------------- */
  function renderLook() {
    var t = draft.theme;
    var sw = PRESETS.map(function (p, i) { var on = p.primary === t.primary && p.soft === t.soft; return '<button class="sw ' + (on ? 'on' : '') + '" data-preset="' + i + '"><i><b style="background:' + p.primary + '"></b><b style="background:' + p.soft + '"></b><b style="background:' + p.blush + '"></b></i>' + p.n + '</button>'; }).join('');
    var cf = [['primary', 'Buttons & accents'], ['primaryDark', 'Hover / dark accent'], ['soft', 'Soft pink'], ['blush', 'Blush background'], ['text', 'Text']];
    $('#panel').innerHTML =
      '<div class="box"><h2>Color theme</h2><p class="hint">Pick a preset or fine-tune each color.</p><div class="swatches">' + sw + '</div>' +
      '<div class="colors">' + cf.map(function (c) { return '<label>' + c[1] + '<input type="color" data-c="' + c[0] + '" value="' + t[c[0]] + '"></label>'; }).join('') + '</div></div>' +
      '<div class="box"><h2>Button style</h2><div class="swatches">' + ['soft:Soft white', 'solid:Solid pink', 'outline:Outline'].map(function (s) { var p = s.split(':'); return '<button class="sw ' + (t.buttonStyle === p[0] ? 'on' : '') + '" data-bs="' + p[0] + '">' + p[1] + '</button>'; }).join('') + '</div></div>';
  }

  /* ---------------- SEO ---------------- */
  function renderSeo() {
    var s = draft.seo;
    $('#panel').innerHTML =
      '<div class="box"><h2>Search &amp; sharing</h2><p class="hint">Controls the page title in Google and the preview card when your link is shared in Instagram, iMessage, Snapchat, X and more.</p>' +
      '<div class="field"><label>Page title</label><input type="text" data-s="title" maxlength="120" value="' + esc(s.title) + '"></div>' +
      '<div class="field"><label>Description</label><textarea data-s="description" maxlength="300">' + esc(s.description) + '</textarea></div>' +
      '<div class="field"><label>Website address</label><input type="url" data-s="url" value="' + esc(s.url) + '" placeholder="https://alyssastone.com"></div>' +
      '<div class="field"><label>Share image</label><div class="avatar-row"><img id="ogImg" style="border-radius:14px;width:140px;height:74px" alt="" src="' + esc(s.ogImage || draft.profile.avatar) + '"><div><button class="btn ghost" id="ogBtn">Upload image</button> <button class="btn ghost" id="ogClear">Use profile photo</button><input type="file" id="ogFile" accept="image/*" hidden><p class="hint" style="margin-top:6px">Best size 1200×630. Previews on social apps update after you publish (they cache for a while).</p></div></div></div></div>' +
      '<div class="box"><h2>Analytics</h2><p class="hint">Clicks and visits are already counted privately by this site (see the Links tab). Optionally add Google Analytics too.</p>' +
      '<div class="field"><label>Google Analytics ID (optional)</label><input type="text" data-an="gaId" value="' + esc(draft.analytics.gaId) + '" placeholder="G-XXXXXXXXXX"></div>' +
      '<p class="hint" style="margin-top:10px">Every click also pushes a <code>link_click</code> event to <code>window.dataLayer</code>, so Google Tag Manager, Meta Pixel, etc. can be added later without code changes to the buttons.</p></div>' +
      '<div class="box"><h2>Last 14 days of visits</h2><div class="bars">' + (function () { var d = (stats && stats.views.daily) || {}, ks = Object.keys(d), m = Math.max.apply(null, ks.map(function (k) { return d[k]; }).concat(1)); return ks.map(function (k) { return '<i title="' + k + ': ' + d[k] + '" style="height:' + Math.max(5, d[k] / m * 100) + '%"></i>'; }).join(''); })() + '</div>' +
      '<p style="margin-top:14px"><button class="btn danger" id="resetStats">Reset statistics</button></p></div>';
    $('#ogBtn').onclick = function () { $('#ogFile').click(); };
    $('#ogFile').onchange = function () { uploadImage(this.files[0]).then(function (u) { draft.seo.ogImage = u; $('#ogImg').src = u; changed(); }).catch(function (e) { toast(e.message, true); }); };
    $('#ogClear').onclick = function () { draft.seo.ogImage = ''; $('#ogImg').src = draft.profile.avatar; changed(); };
    $('#resetStats').onclick = function () { if (confirm('Reset all visit and click counts to zero?')) api('POST', '/api/admin/reset-stats', {}).then(load).then(function () { renderSeo(); toast('Statistics reset'); }); };
  }

  /* ---------------- security ---------------- */
  function renderSecurity() {
    $('#panel').innerHTML =
      (meta.defaultPasswordFile ? '<div class="warn"><b>Heads up:</b> you are still using the auto-generated first-run password. Change it below — the temporary copy on the server is deleted when you do.</div>' : '') +
      (meta.envPassword ? '<div class="box"><h2>Password</h2><p class="hint">Your password is set by the <code>ADMIN_PASSWORD</code> environment variable on your host. Change it in your hosting dashboard.</p></div>' :
        '<div class="box"><h2>Change password</h2><div class="field"><label>Current password</label><input type="password" id="pwCur" autocomplete="current-password"></div><div class="field"><label>New password (10+ characters)</label><input type="password" id="pwNew" autocomplete="new-password"></div><div class="field"><label>Repeat new password</label><input type="password" id="pwNew2" autocomplete="new-password"></div><p style="margin-top:14px"><button class="btn primary" id="pwBtn">Update password</button></p></div>') +
      '<div class="box"><h2>Safety tips</h2><p class="hint">Use a long, unique password. Only sign in on devices you trust. Your dashboard is at <code>/admin</code> and is not linked from your public site.</p></div>';
    var b = $('#pwBtn');
    if (b) b.onclick = function () {
      if ($('#pwNew').value !== $('#pwNew2').value) return toast('New passwords do not match', true);
      api('POST', '/api/admin/password', { current: $('#pwCur').value, next: $('#pwNew').value }).then(function () { meta.defaultPasswordFile = false; toast('Password updated 🔒'); renderSecurity(); }).catch(function (e) { toast(e.message, true); });
    };
  }

  /* ---------------- non-link field handlers ---------------- */
  function handleOther(e) {
    var t = e.target, d = t.dataset, v = t.type === 'checkbox' ? t.checked : t.value;
    if (d.p) draft.profile[d.p] = v;
    else if (d.ft) draft.footer.text = v;
    else if (d.a) draft.adult[d.a] = v;
    else if (d.g) draft.adult.gate[d.g] = v;
    else if (d.s) draft.seo[d.s] = v;
    else if (d.an) draft.analytics[d.an] = v;
    else if (d.c) { draft.theme[d.c] = v; }
    changed();
  }
  function handleOtherClick(e) {
    var p = e.target.closest('[data-preset]');
    if (p) { Object.assign(draft.theme, PRESETS[+p.dataset.preset]); delete draft.theme.n; renderLook(); changed(); return; }
    var b = e.target.closest('[data-bs]');
    if (b) { draft.theme.buttonStyle = b.dataset.bs; renderLook(); changed(); }
  }

  boot();
})();
