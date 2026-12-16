// White build: themes/cinema-ui.css (the shared component layer) loads right after themes/cinema.css, then
// themes/cinema-white.css (the daylight palette).
// Preview switcher: design direction (?theme=civic|cinema), colorway (?colorway=<id>) and typeface (?type=system|barlow).
// Loaded in <head> so every stylesheet below blocks rendering and the first paint is already right.
// Each choice is remembered in localStorage (ss-theme, ss-colorway, ss-type) unless the page is a compare frame (?frame=1).
// Load order it writes, after the page's own site.css / page CSS:
//   [Barlow from Google Fonts, only when type=barlow] -> lettering.css -> colorways.css -> themes/<t>.css -> themes/<t>.js -> media.js
// Both directions use Serve Source's field photos and video (media.js, html[data-media=field]).
// Showcase, Clarity and Bold were retired on 2026-11-06 (files in /_archive); any other theme name falls back to civic.
// compare.html loads this file with data-registry: it then only publishes window.SS_PREVIEW (the lists) and writes nothing.
(function () {
  var REG = {
    themes: [
      ['cinema', 'Cinema', 'Flagship, field photography'],
    ],
    colorways: [
      ['platform', 'Platform', "The guide's web decisions (default)"],
      ['impact-report', 'Impact Report', '2025 Impact Report navy; borrows Print Navy #002249'],
      ['mission-control', 'Mission Control', 'Serve Bot deep-navy canvas; borrows Deep Serve Navy #0B2A4A'],
      ['daylight', 'Daylight', 'White space; navy only in the hero and closing band'],
      ['community', 'Community', 'Platform plus teal and more light orange on navy'],
    ],
    types: [
      ['barlow', 'Barlow', 'Barlow Semi Condensed + Barlow: the print headline face and what the demo shows today (default)'],
      ['system', 'System', "System font: the guide's website rule"],
      ['public-sans', 'Public Sans', 'Public Sans throughout: civic and plain-spoken'],
      ['franklin-serif', 'Franklin + Serif', 'Libre Franklin headings, Source Serif 4 reading text: report-like'],
      ['atkinson', 'Atkinson Hyperlegible', 'Atkinson Hyperlegible Next: built for low-vision readers'],
      ['archivo', 'Archivo', 'Archivo semi-condensed headings, Archivo text: sturdy field-guide grotesque'],
    ],
    barlowHref: 'https://fonts.googleapis.com/css2?family=Barlow:ital,wght@0,400;0,500;0,600;0,700;1,400&family=Barlow+Semi+Condensed:wght@400;500;600;700;800&display=swap',
  };
  var ids = function (list) { return list.map(function (x) { return x[0]; }); };
  REG.ids = { theme: ids(REG.themes), colorway: ids(REG.colorways), type: ids(REG.types) };
  REG.defaults = { theme: 'cinema', colorway: 'platform', type: 'barlow' };
  window.SS_PREVIEW = REG;
  var me = document.currentScript;
  if (me && me.hasAttribute('data-registry')) return;

  var root = document.documentElement, q = new URLSearchParams(location.search), frame = q.has('frame');
  function store(key, v) { if (frame) return; try { localStorage.setItem('ss-' + key, v); } catch (e) {} }
  // A requested value wins (an unknown one falls back to the default); otherwise the remembered one; otherwise the default.
  function choose(key) {
    var ok = REG.ids[key], v = q.get(key);
    if (v !== null) { if (ok.indexOf(v) < 0) v = REG.defaults[key]; store(key, v); return v; }
    try { v = localStorage.getItem('ss-' + key); } catch (e) { v = null; }
    if (ok.indexOf(v) < 0) { if (v) store(key, REG.defaults[key]); v = REG.defaults[key]; }
    return v;
  }
  var t = 'cinema', cw = REG.defaults.colorway, ty = REG.defaults.type; // demo: Cinema only
  // Configurator (assets/js/configurator.js owns the live switching): read the saved picks now, in <head>, so the first
  // paint already carries the chosen typeface, colorway and site-wide options. #cfg=<base64url JSON> wins, then
  // window.name (survives link clicks inside the iframe), then localStorage 'ss-config'.
  var CFG = window.SS_CFG = {
    fonts: {
      'barlow': '', // Cinema's own @import already loads Barlow + Barlow Semi Condensed
      'system': '',
      'public-sans': 'https://fonts.googleapis.com/css2?family=Public+Sans:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&display=swap',
      'franklin-serif': 'https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700;800&family=Source+Serif+4:ital,opsz,wght@0,8..60,400;0,8..60,600;1,8..60,400&display=swap',
      'atkinson': 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:ital,wght@0,400;0,500;0,600;0,700;0,800;1,400&display=swap',
      'archivo': 'https://fonts.googleapis.com/css2?family=Archivo:ital,wdth,wght@0,62..125,400..800;1,100,400&display=swap'
    },
    decode: function (str) {
      try { str = str.replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '=';
        return JSON.parse(decodeURIComponent(escape(atob(str)))); } catch (e) { return null; }
    },
    encode: function (obj) {
      return btoa(unescape(encodeURIComponent(JSON.stringify(obj)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    read: function () {
      // newest saved copy wins (t, ms); same rule as configurator.js
      var m = /(?:^#|&)cfg=([^&]+)/.exec(location.hash), c = [m ? CFG.decode(m[1]) : null], st = null;
      if (/^ss-config:/.test(window.name || '')) { try { c.push(JSON.parse(window.name.slice(10))); } catch (e) {} }
      try { c.push(JSON.parse(localStorage.getItem('ss-config') || 'null')); } catch (e) {}
      c.forEach(function (x) { if (x && typeof x === 'object' && (!st || (+x.t || 0) > (+st.t || 0))) st = x; });
      st = st && typeof st === 'object' ? st : {};
      st.picks = st.picks || {}; st.globals = st.globals || {};
      return st;
    },
    font: function (ty) {
      var href = CFG.fonts[ty]; if (!href || document.getElementById('ss-font-' + ty)) return;
      var l = document.createElement('link'); l.rel = 'stylesheet'; l.id = 'ss-font-' + ty; l.href = href;
      (document.head || document.documentElement).appendChild(l);
    },
    // Globals become html attributes: data-o-<name>; typeface also drives data-type, colorway drives data-colorway.
    applyGlobals: function (g) {
      g = g || {};
      Array.prototype.slice.call(root.attributes).forEach(function (a) {
        if (a.name.indexOf('data-o-') === 0 && !(a.name.slice(7) in g)) root.removeAttribute(a.name);
      });
      Object.keys(g).forEach(function (k) {
        var v = String(g[k]); if (!/^[a-z0-9-]+$/i.test(k) || !/^[a-z0-9-]+$/i.test(v)) return;
        root.setAttribute('data-o-' + k, v);
      });
      var ty = g.typeface && CFG.fonts.hasOwnProperty(g.typeface) ? g.typeface : 'barlow';
      root.setAttribute('data-type', ty); REG.type = ty; CFG.font(ty);
      var c = g.colorway && REG.ids.colorway.indexOf(g.colorway) >= 0 ? g.colorway : REG.defaults.colorway;
      root.setAttribute('data-colorway', c); REG.colorway = c;
    }
  };
  CFG.state = CFG.read();
  REG.theme = t; REG.colorway = cw; REG.type = ty; REG.frame = frame;
  root.setAttribute('data-theme', t);
  root.setAttribute('data-media', 'field');
  root.setAttribute('data-colorway', cw);
  root.setAttribute('data-type', ty);
  CFG.applyGlobals(CFG.state.globals);

  var font = '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
    '';
  document.write(font +
    '<link rel="stylesheet" href="assets/css/lettering.css"><link rel="stylesheet" href="assets/css/colorways.css">' +
    '<link rel="stylesheet" href="assets/css/themes/' + t + '.css"><link rel="stylesheet" href="assets/css/themes/cinema-ui.css"><link rel="stylesheet" href="assets/css/themes/cinema-white.css"><script src="assets/js/themes/' + t + '.js"><\/script>' +
    '<script src="assets/js/media.js"><\/script>' +
    '<link rel="stylesheet" href="assets/css/motion.css"><script src="assets/js/motion.js"><\/script>' +
    '<link rel="stylesheet" href="assets/css/brand-colors.css">' +
    '<link rel="stylesheet" href="assets/css/options.css">');

  // Colorways are pure CSS, so the ribbon switches them in place; the URL and the remembered choice follow.
  REG.setColorway = function (id) {
    if (REG.ids.colorway.indexOf(id) < 0) return;
    REG.colorway = id; root.setAttribute('data-colorway', id); store('colorway', id);
    try { var u = new URL(location.href); u.searchParams.set('colorway', id); history.replaceState(history.state, '', u); } catch (e) {}
  };
})();
