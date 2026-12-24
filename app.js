(function () {
  'use strict';
  var app = document.getElementById('app');
  var inFrame = window.parent !== window;
  var cfg = window.__SITE__;

  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function applyTheme(t) {
    var r = document.documentElement.style;
    r.setProperty('--primary', t.primary); r.setProperty('--primary-dark', t.primaryDark);
    r.setProperty('--soft', t.soft); r.setProperty('--blush', t.blush); r.setProperty('--text', t.text);
    document.body.dataset.style = t.buttonStyle || 'soft';
  }
  function isLive(l) {
    if (!l.visible) return false;
    var now = Date.now();
    if (l.startsAt && Date.parse(l.startsAt) > now) return false;
    if (l.expiresAt && Date.parse(l.expiresAt) < now) return false;
    return true;
  }
  function timeLeft(iso) {
    var ms = Date.parse(iso) - Date.now(); if (ms <= 0) return '';
    var d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5);
    return d >= 2 ? 'Ends in ' + d + ' days' : h >= 1 ? 'Ends in ' + h + 'h' : 'Ends soon';
  }
  function track(link) {
    if (inFrame) return;
    try { var b = new Blob([JSON.stringify({ id: link.id })], { type: 'application/json' }); navigator.sendBeacon('/api/click', b); } catch (e) {}
    try { (window.dataLayer = window.dataLayer || []).push({ event: 'link_click', link_id: link.id, link_title: link.title, link_kind: link.kind }); } catch (e) {}
    if (window.gtag) try { window.gtag('event', 'select_content', { content_type: 'link', item_id: link.id, link_title: link.title }); } catch (e) {}
  }
  function toast(msg) {
    var t = document.querySelector('.toast') || document.body.appendChild(el('div', 'toast'));
    t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove('show'); }, 2000);
  }

  function render(c) {
    cfg = c; applyTheme(c.theme); app.innerHTML = '';
    var share = el('button', 'share', window.ICONS.svg('share', { size: 20 }));
    share.setAttribute('aria-label', 'Share this page');
    share.onclick = function () {
      var data = { title: c.profile.name, url: location.origin + '/' };
      if (navigator.share && !inFrame) navigator.share(data).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(data.url).then(function () { toast('Link copied ✨'); });
    };
    app.appendChild(share);

    var prof = el('header', 'profile');
    prof.innerHTML = '<div class="avatar-wrap"><img class="avatar" alt="' + esc(c.profile.name) + '" width="128" height="128" fetchpriority="high" src="' + esc(c.profile.avatar) + '"></div>' +
      '<h1 class="name">' + esc(c.profile.name) + (c.profile.verified ? '<svg class="verified" viewBox="0 0 24 24" aria-label="Verified"><path fill="currentColor" d="M12 1.8l2.4 1.7 2.9-.2 1.2 2.7 2.6 1.3-.3 2.9L22 12l-1.2 2 .3 2.9-2.6 1.3-1.2 2.7-2.9-.2L12 22.2l-2.4-1.7-2.9.2-1.2-2.7-2.6-1.3.3-2.9L2 12l1.2-2-.3-2.9 2.6-1.3 1.2-2.7 2.9.2z"/><path fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M8 12.2l2.7 2.7L16 9.5"/></svg>' : '') + '</h1>' +
      (c.profile.bio ? '<p class="bio">' + esc(c.profile.bio) + '</p>' : '');
    app.appendChild(prof);

    var list = el('ul', 'links'); var n = 0;
    c.links.filter(isLive).forEach(function (l, i) {
      var li = el('li'); li.style.animationDelay = (0.15 + i * 0.06) + 's';
      var a = el('a', 'link' + (l.kind === 'adult' ? ' adult' : '') + ((l.badge || l.expiresAt) ? ' has-badge' : ''));
      a.href = l.url || '#'; a.dataset.id = l.id;
      var ext = /^https?:/i.test(l.url) && l.kind !== 'adult';
      if (ext) { a.target = '_blank'; a.rel = 'noopener noreferrer'; }
      var color = window.ICONS.colors[l.icon];
      var icoStyle = (color && l.kind !== 'adult' && document.body.dataset.style === 'soft') ? ' style="--ic:' + color + '1f;--icf:' + (l.icon === 'snapchat' ? '#c9b800' : color) + '"' : '';
      var badge = l.badge || (l.expiresAt ? timeLeft(l.expiresAt) : '');
      var sub = l.subtitle ? '<small>' + esc(l.subtitle) + '</small>' : '';
      a.innerHTML = '<span class="ico"' + icoStyle + '>' + window.ICONS.svg(l.icon, { size: 24 }) + '</span>' +
        '<span class="txt">' + esc(l.title) + sub + '</span>' +
        '<span class="dots" aria-hidden="true">⋯</span>' + (badge ? '<span class="badge">' + esc(badge) + '</span>' : '');
      a.addEventListener('click', function (e) {
        if (inFrame) { e.preventDefault(); return; }
        track(l);
      });
      li.appendChild(a); list.appendChild(li); n++;
    });
    if (n) app.appendChild(list); else app.appendChild(el('p', 'empty', 'Links coming soon ✨'));
    app.appendChild(el('footer', 'footer', esc(c.footer.text)));
    if (c.seo && !inFrame) document.title = c.seo.title;
  }

  // Google Analytics (optional, only when an ID is set in admin and not in preview)
  function loadGA(id) {
    if (!id || inFrame || window.gtag) return;
    var s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id); document.head.appendChild(s);
    window.dataLayer = window.dataLayer || []; window.gtag = function () { window.dataLayer.push(arguments); };
    window.gtag('js', new Date()); window.gtag('config', id);
  }

  // Live preview from the admin dashboard (same-origin only)
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'as-preview') return;
    render(e.data.config);
  });
  if (inFrame) window.parent.postMessage({ type: 'as-ready' }, location.origin);

  render(cfg);
  if (cfg.analytics) loadGA(cfg.analytics.gaId);
})();
