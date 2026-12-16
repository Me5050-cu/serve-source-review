/* Serve Source configurator runtime. Included (defer) on every demo page.
   - Reads variants/registry.json (no registry: section swapping is off, site-wide options still work).
   - State: { picks: { <id>: 'a'|'b'|'c'|'d' }, globals: { <name>: <value> } }.
     Initial state: #cfg=<base64url JSON>, else window.name (kept across link clicks in the iframe), else
     localStorage 'ss-config'. theme.js already applied the globals in <head> for a flash-free first paint.
   - Parent frame messages:
       {type:'ss-config', state}  apply live, no reload
       {type:'ss-focus', id}      scroll that section (or its variant) into view and pulse an orange outline
     Replies: {type:'ss-nav', page} on load; {type:'ss-ready', page, ids} after every apply.
   - Picks for THIS page (meta.page file name, or 'all'): k != 'c' uses the fragment embedded in registry.json (meta.frag[k].html/.css,
     built by tools/build-registry.py), else fetches variants/<id>/<k>.html (+ optional <k>.css, linked once), and inserts it
     right after the C element with data-variant-of=<id>, hiding C; "none" hides C; 'c' restores C.
     Sections that core.js renders late are waited for (MutationObserver, up to ~5 s).
   - Internal links keep the state: the #cfg hash is appended on click, window.name and localStorage also carry it. */
(function () {
  'use strict';
  var root = document.documentElement;
  var page = (location.pathname.split('/').pop() || 'index.html');
  var CFG = window.SS_CFG || null;
  var registry = null;           // { id: meta }
  var fragCache = {};            // url -> Promise<string>
  var state = CFG && CFG.state ? CFG.state : readState();
  var applySeq = 0;
  var parentWin = window.parent && window.parent !== window ? window.parent : null;

  function b64d(s) {
    try { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return JSON.parse(decodeURIComponent(escape(atob(s)))); } catch (e) { return null; }
  }
  function b64e(o) { return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function readState() {
    // Newest wins: every saved copy carries t (ms). A #cfg hash left over in the address (reload, Back) must not undo a
    // later change sent by the panel; with no t anywhere the order is #cfg, window.name, localStorage.
    var m = /(?:^#|&)cfg=([^&]+)/.exec(location.hash), c = [m ? b64d(m[1]) : null];
    if (/^ss-config:/.test(window.name || '')) { try { c.push(JSON.parse(window.name.slice(10))); } catch (e) {} }
    try { c.push(JSON.parse(localStorage.getItem('ss-config') || 'null')); } catch (e) {}
    var st = null;
    c.forEach(function (x) { if (x && typeof x === 'object' && (!st || (+x.t || 0) > (+st.t || 0))) st = x; });
    return norm(st);
  }
  function norm(st) {
    st = st && typeof st === 'object' ? st : {};
    return { picks: st.picks && typeof st.picks === 'object' ? st.picks : {}, globals: st.globals && typeof st.globals === 'object' ? st.globals : {}, t: +st.t || 0 };
  }
  function persist() {
    var json = JSON.stringify(state);
    try { window.name = 'ss-config:' + json; } catch (e) {}
    try { localStorage.setItem('ss-config', json); } catch (e) {}
  }
  function post(msg) { if (parentWin) { try { parentWin.postMessage(msg, '*'); } catch (e) {} } }

  /* ---------- globals ---------- */
  var FONT_FALLBACK = {
    'public-sans': 'https://fonts.googleapis.com/css2?family=Public+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&display=swap',
    'franklin-serif': 'https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700;800&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=swap',
    'atkinson': 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&display=swap',
    'archivo': 'https://fonts.googleapis.com/css2?family=Archivo:ital,wdth,wght@0,62..125,400..800;1,100,400&display=swap'
  };
  function applyGlobals(g) {
    if (CFG && CFG.applyGlobals) { CFG.applyGlobals(g); return; }
    g = g || {};
    [].slice.call(root.attributes).forEach(function (a) { if (a.name.indexOf('data-o-') === 0 && !(a.name.slice(7) in g)) root.removeAttribute(a.name); });
    Object.keys(g).forEach(function (k) { var v = String(g[k]); if (/^[a-z0-9-]+$/i.test(k) && /^[a-z0-9-]+$/i.test(v)) root.setAttribute('data-o-' + k, v); });
    var ty = g.typeface || 'barlow'; root.setAttribute('data-type', ty);
    if (FONT_FALLBACK[ty] && !document.getElementById('ss-font-' + ty)) {
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.id = 'ss-font-' + ty; l.href = FONT_FALLBACK[ty]; document.head.appendChild(l);
    }
    root.setAttribute('data-colorway', g.colorway || 'platform');
  }

  /* ---------- section variants ---------- */
  function idsHere() {
    if (!registry) return [];
    return Object.keys(registry).filter(function (id) { var p = String(registry[id].page || 'index.html').split(/[?#]/)[0]; return p === 'all' || p === page; });
  }
  function waitFor(selector, ms) {
    return new Promise(function (resolve) {
      var el = null;
      try { el = document.querySelector(selector); } catch (e) { resolve(null); return; }
      if (el) { resolve(el); return; }
      var done = false;
      var mo = new MutationObserver(function () {
        var e = document.querySelector(selector);
        if (e && !done) { done = true; mo.disconnect(); resolve(e); }
      });
      mo.observe(document.documentElement, { childList: true, subtree: true });
      setTimeout(function () { if (!done) { done = true; mo.disconnect(); resolve(document.querySelector(selector)); } }, ms || 5000);
    });
  }
  function fetchText(url) {
    if (!fragCache[url]) {
      fragCache[url] = fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status + ' ' + url); return r.text(); });
      fragCache[url].catch(function () { delete fragCache[url]; });
    }
    return fragCache[url];
  }
  function inlineFrag(id, k) {
    var f = registry && registry[id] && registry[id].frag; return f && f[k] && typeof f[k].html === 'string' ? f[k] : null;
  }
  function ensureCss(id, k) {
    var key = 'ss-v-' + id + '-' + k;
    if (document.getElementById(key)) return;
    var inl = inlineFrag(id, k);
    if (inl) {
      // registry.json carries the fragment css: no extra request (fonts @import inside still load)
      if (inl.css) { var st = document.createElement('style'); st.id = key; st.textContent = inl.css; document.head.appendChild(st); }
      return;
    }
    var href = 'variants/' + id + '/' + k + '.css';
    // optional file: only link it when it exists, so a missing one never logs an error
    fetch(href, { method: 'HEAD', cache: 'no-cache' }).then(function (r) {
      if (r.status === 404 || document.getElementById(key)) return;
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.id = key; l.href = href; document.head.appendChild(l);
    }).catch(function () {});
  }
  function hideC(el) {
    if (!el) return;
    if (!el.hasAttribute('data-cfg-hidden')) el.setAttribute('data-cfg-hidden', el.hidden ? 'was-hidden' : '1');
    el.hidden = true; el.style.setProperty('display', 'none', 'important');
  }
  function showC(el) {
    if (!el || !el.hasAttribute('data-cfg-hidden')) return;
    var was = el.getAttribute('data-cfg-hidden'); el.removeAttribute('data-cfg-hidden');
    el.style.removeProperty('display'); el.hidden = was === 'was-hidden';
  }
  function removeFragments(id, keep) {
    document.querySelectorAll('[data-variant-of="' + cssEsc(id) + '"]').forEach(function (n) { if (n.getAttribute('data-variant-key') !== keep) n.remove(); });
  }
  function cssEsc(s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/"/g, '\\"'); }
  function rehydrate(node) {
    // core.js fills <span data-icon="name"> with its SVG set (hydrateIcons is a global binding from core.js)
    try { if (typeof hydrateIcons === 'function') hydrateIcons(node); } catch (e) {}
    if (node.matches && node.matches('[data-icon]')) { try { node.innerHTML = icon(node.getAttribute('data-icon')); } catch (e) {} }
    try { if (typeof window.ssBrandBackdrops === 'function' && node.matches('.hero, .page-hero, .cta, .net-hero')) window.ssBrandBackdrops(node.parentElement); } catch (e) {}
    // inline <script> in a fragment does not run via innerHTML: re-create them
    node.querySelectorAll('script').forEach(function (old) {
      var s = document.createElement('script');
      [].slice.call(old.attributes).forEach(function (a) { s.setAttribute(a.name, a.value); });
      s.textContent = old.textContent; old.replaceWith(s);
    });
  }
  function applyPick(id, k, seq) {
    var meta = registry[id]; if (!meta || !meta.selector) return Promise.resolve();
    var opt = meta.options && meta.options[k];
    return waitFor(meta.selector, 5000).then(function (c) {
      if (seq !== applySeq) return;
      if (!c) return;
      if (!k || k === 'c' || !opt) { removeFragments(id, null); showC(c); return; }
      if (opt.none) { removeFragments(id, null); hideC(c); return; }
      var existing = document.querySelector('[data-variant-of="' + cssEsc(id) + '"][data-variant-key="' + k + '"]');
      if (existing) { removeFragments(id, k); hideC(c); return; }
      ensureCss(id, k);
      var inl = inlineFrag(id, k);
      return (inl ? Promise.resolve(inl.html) : fetchText('variants/' + id + '/' + k + '.html')).then(function (html) {
        if (seq !== applySeq) return;
        var tpl = document.createElement('template'); tpl.innerHTML = html.trim();
        var nodes = [].slice.call(tpl.content.childNodes).filter(function (n) { return n.nodeType === 1; });
        if (!nodes.length) return;
        removeFragments(id, null);
        var anchor = c;
        nodes.forEach(function (n) {
          n.setAttribute('data-variant-of', id); n.setAttribute('data-variant-key', k);
          anchor.after(n); anchor = n; rehydrate(n);
        });
        hideC(c);
      }).catch(function (e) {
        // a missing fragment leaves the current (C) section in place rather than a hole
        removeFragments(id, null); showC(c);
        if (window.console) console.warn('[configurator] ' + e.message);
      });
    });
  }
  function applyPicks() {
    var seq = ++applySeq;
    if (!registry) return Promise.resolve();
    return Promise.all(idsHere().map(function (id) { return applyPick(id, state.picks[id] || 'c', seq); }));
  }

  function apply(newState, from) {
    state = norm(newState);
    if (from !== 'boot') state.t = Date.now();
    if (CFG) CFG.state = state;
    persist();
    if (from !== 'boot' && /(?:^#|&)cfg=/.test(location.hash)) {
      // keep the address in step so a reload shows the same picks
      try { history.replaceState(history.state, '', location.href.split('#')[0] + '#cfg=' + b64e(state)); } catch (e) {}
    }
    applyGlobals(state.globals);
    return applyPicks().then(function () {
      post({ type: 'ss-ready', page: page, ids: idsHere() });
    });
  }

  /* ---------- focus pulse ---------- */
  var styleTag = document.createElement('style');
  styleTag.textContent =
    '[data-cfg-focus]{outline:3px solid #cc5500 !important;outline-offset:-3px;animation:ssCfgPulse 1.5s ease-out 1;scroll-margin-top:96px}' +
    '@keyframes ssCfgPulse{0%{outline-color:rgba(204,85,0,1);box-shadow:0 0 0 0 rgba(204,85,0,.45)}60%{box-shadow:0 0 0 14px rgba(204,85,0,0)}100%{outline-color:rgba(204,85,0,0);box-shadow:0 0 0 0 rgba(204,85,0,0)}}' +
    '@media (prefers-reduced-motion: reduce){[data-cfg-focus]{animation:none}}';
  document.head.appendChild(styleTag);
  function focusSection(id) {
    if (!registry || !registry[id]) return;
    var frag = document.querySelector('[data-variant-of="' + cssEsc(id) + '"]');
    var c = null; try { c = document.querySelector(registry[id].selector); } catch (e) {}
    var el = frag || (c && !c.hasAttribute('data-cfg-hidden') ? c : null);
    if (!el) {
      // hidden ("none"): point at where it would be
      el = c && (c.nextElementSibling || c.previousElementSibling || c.parentElement);
    }
    if (!el) return;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.style.scrollMarginTop = '96px';
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    el.removeAttribute('data-cfg-focus'); void el.offsetWidth; el.setAttribute('data-cfg-focus', '');
    clearTimeout(el._cfgT); el._cfgT = setTimeout(function () { el.removeAttribute('data-cfg-focus'); }, 1600);
  }

  /* ---------- links keep the state ---------- */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href]'); if (!a || e.defaultPrevented) return;
    if (a.target && a.target !== '_self') return;
    var href = a.getAttribute('href'); if (!href || /^(#|mailto:|tel:|javascript:)/i.test(href)) return;
    var u; try { u = new URL(href, location.href); } catch (err) { return; }
    if (u.origin !== location.origin || !/\.html$/i.test(u.pathname) && !/\/$/.test(u.pathname)) return;
    persist();
    if (!u.hash) { u.hash = 'cfg=' + b64e(state); a.href = u.toString(); }
  }, true);

  /* ---------- parent messages ---------- */
  window.addEventListener('message', function (e) {
    var d = e.data; if (!d || typeof d !== 'object') return;
    if (parentWin && e.source && e.source !== parentWin) return;
    if (d.type === 'ss-config' && d.state) apply(d.state, 'parent');
    else if (d.type === 'ss-focus' && d.id) {
      var go = function () { focusSection(d.id); };
      if (registry) go(); else regReady.then(go);
    }
  });

  /* ---------- boot ---------- */
  post({ type: 'ss-nav', page: page, title: document.title });
  var regReady = fetch('variants/registry.json', { cache: 'no-cache' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .catch(function () { return null; })
    .then(function (reg) {
      if (reg && Array.isArray(reg)) { var o = {}; reg.forEach(function (m) { if (m && m.id) o[m.id] = m; }); reg = o; }
      else if (reg && reg.changes && Array.isArray(reg.changes)) { var o2 = {}; reg.changes.forEach(function (m) { if (m && m.id) o2[m.id] = m; }); reg = o2; }
      registry = reg && typeof reg === 'object' ? reg : null;
    });
  regReady.then(function () { return apply(state, 'boot'); });

  window.SSConfigurator = { apply: apply, focus: focusSection, state: function () { return state; }, page: page, encode: b64e };
})();
