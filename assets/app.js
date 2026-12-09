(() => {
  'use strict';
  const root = document.documentElement;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const reduced = root.classList.contains('reduced');
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const gsap = window.gsap, ST = window.ScrollTrigger;
  const motion = !!(gsap && ST) && !reduced;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const scene = (name, fn) => { try { return fn(); } catch (e) { console.warn('[mem:' + name + ']', e); } };

  /* ── Konstanten zum Tunen ─────────────────────────── */
  const CFG = {
    loaderMin: 2100,        // ms: Mindestdauer (Logo zeichnet sich)
    loaderMax: 4500,        // ms: spätestens dann startet die Seite
    formEndpoint: '',       // Formular-Empfänger (server/mem-anfrage/anfrage.php auf dem MEM-Webspace), z. B. 'https://www.mem-rastede.de/mem-anfrage/anfrage.php'. Leer = Demo-Modus. Fremde Domain auch in der CSP (index.html, connect-src) eintragen
  };

  if (motion) { gsap.registerPlugin(ST); gsap.defaults({ ease: 'expo.out' }); root.classList.add('motion'); }
  else if (!reduced) root.classList.add('static');
  let lenis = null;

  const page = root.dataset.page || 'pv';
  scene('loader', initLoader);
  scene('via', initVia);
  scene('doors', initDoors);
  scene('thread', initThread);
  scene('foot-sun', initFootSun);
  scene('header', initHeader);
  scene('menu', initMenu);
  scene('anchors', initAnchors);
  scene('ask', initAsk);
  scene('steps', initSteps);
  scene('build', initBuild);
  scene('qbar', initQuickbar);
  if (motion) {
    scene('lenis', initLenis);
    scene('reveal', initReveal);
    scene('hero-exit', initHeroExit);
    scene('process', initProcess);
    const refresh = () => ST.refresh();
    document.fonts && document.fonts.ready.then(refresh);
    addEventListener('load', refresh, { once: true });
    addEventListener('mem:layout', () => setTimeout(refresh, 50));
  } else {
    $$('.proc > li:not(.proc__line)').forEach((li) => li.classList.add('is-lit'));
  }

  /* ── Ladebildschirm: Logo zeichnet sich, dann öffnet sich der Horizont ── */
  function initLoader() {
    const el = $('#loader');
    let done = false;
    const finish = () => {
      if (done) return; done = true;
      if (el) { el.classList.add('is-done'); setTimeout(() => el.remove(), 1700); }
      root.classList.add('ready');
      window.__memIntro = true;
      dispatchEvent(new CustomEvent('mem:intro'));
    };
    // Aus einem anderen Bereich gekommen: kein Logo-Intro, der Vorhang hebt sich, sobald die Szene steht
    if (root.classList.contains('via')) {
      el && el.remove();
      let up = false;
      const lift = () => { if (up) return; up = true; requestAnimationFrame(() => { root.classList.add('revealed'); finish(); }); };
      addEventListener('mem:gl-ready', () => setTimeout(lift, 60), { once: true });
      addEventListener('mem:nb-ready', () => setTimeout(lift, 60), { once: true });
      addEventListener('mem:gl-fail', lift, { once: true });
      setTimeout(lift, reduced ? 0 : 1100);
      return;
    }
    if (!el || reduced) { el && el.remove(); return finish(); }
    requestAnimationFrame(() => el.classList.add('is-on'));
    const t0 = performance.now();
    let gl = false, loaded = document.readyState === 'complete';
    addEventListener('mem:gl-ready', () => (gl = true), { once: true });
    addEventListener('mem:gl-fail', () => (gl = true), { once: true });
    addEventListener('load', () => (loaded = true), { once: true });
    setTimeout(finish, CFG.loaderMax + 1500);
    const tick = () => {
      if (done) return;
      const t = performance.now() - t0;
      el.style.setProperty('--p', Math.min(1, t / CFG.loaderMin).toFixed(3));
      if (t > CFG.loaderMin && ((gl && loaded) || t > CFG.loaderMax)) return finish();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /* ── Energielinie: von der Sonne im Hero durch alle Kapitel bis in den Footer ── */
  function initThread() {
    const host = $('#thread'), svg = $('#th-svg'), footSun = $('#foot-sun');
    if (!host || !svg || !footSun) return;
    const NS = 'http://www.w3.org/2000/svg';
    const base = $('#th-base'), line = $('#th-line'), head = $('#th-head'), halo = $('#th-halo'), grad = $('#th-grad'), nodesG = $('#th-nodes');
    const DARK = '#8FD3F5', LIGHT = '#2F86BD';
    let X = [], Y = [], K = [], L = [], total = 0, D = 0, nodes = [], tones = [], queued = false, lastL = -1;
    const topOf = (el) => el.getBoundingClientRect().top + scrollY;
    function build() {
      const de = document.documentElement, H = innerHeight;
      D = de.scrollHeight;
      host.style.height = D + 'px';
      const W = host.clientWidth, mob = W < 900;
      svg.setAttribute('width', W); svg.setAttribute('height', D); svg.setAttribute('viewBox', '0 0 ' + W + ' ' + D); svg.setAttribute('preserveAspectRatio', 'none');
      svg.style.width = W + 'px'; svg.style.height = D + 'px';
      const gx = mob ? W - 8 : W - 30;
      const sp = window.__memSunPx;
      const sx = (sp ? sp.x : (mob ? 0.52 : 0.7)) * W, sy = (sp ? sp.y + (sp.r || 0) : (mob ? 0.31 : 0.37)) * H;
      const fr = footSun.getBoundingClientRect(), fx = fr.left + fr.width / 2;
      const hz = footSun.parentElement.getBoundingClientRect().bottom + scrollY - 1;
      let swingY = sy + (mob ? H * 0.12 : H * 0.22);
      // Desktop: die Linie biegt über der Schnellanfrage nach rechts ab, statt durch die Karte zu laufen
      const qc = !mob && $('.hero .ask');
      if (qc) { const r = qc.getBoundingClientRect(), top = r.top + scrollY - 24; if (r.right > sx) swingY = Math.min(swingY, Math.max(sy + 12, top)); }
      const segs = [
        [[sx, sy + 4], [sx, sy + (swingY - sy) * 0.75], [gx, sy + (swingY - sy) * 0.25], [gx, swingY]],
        [[gx, swingY], [gx, swingY + 100], [gx, hz - 260], [gx, hz - 140]],
        [[gx, hz - 140], [gx, hz - 30], [gx - 30, hz], [gx - 140, hz]],
        [[gx - 140, hz], [gx - 240, hz], [fx + 120, hz], [fx, hz]],
      ];
      X = []; Y = []; L = []; total = 0;
      segs.forEach(([a, b, c, d], si) => {
        const n = Math.max(12, Math.ceil(Math.hypot(d[0] - a[0], d[1] - a[1]) / 7));
        for (let i = si ? 1 : 0; i <= n; i++) {
          const t = i / n, u = 1 - t;
          const x = u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0];
          const y = u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1];
          if (X.length) total += Math.hypot(x - X[X.length - 1], y - Y[Y.length - 1]);
          X.push(x); Y.push(y); L.push(total);
        }
      });
      // Schlüssel: bis zum Horizont die Höhe, danach die restliche Scrollstrecke
      let iHz = Y.findIndex((y) => y >= hz - 0.5); if (iHz < 0) iHz = Y.length - 1;
      const lHz = L[iHz], rest = Math.max(1, total - lHz);
      K = Y.map((y, i) => (i < iHz ? y : hz + ((L[i] - lHz) / rest) * (D - hz)));
      let d = 'M' + X[0].toFixed(1) + ' ' + Y[0].toFixed(1);
      for (let i = 1; i < X.length; i++) d += 'L' + X[i].toFixed(1) + ' ' + Y[i].toFixed(1);
      base.setAttribute('d', d); line.setAttribute('d', d);
      line.setAttribute('pathLength', total.toFixed(1)); line.style.strokeDasharray = total.toFixed(1);
      // Farbe je nach hellem oder dunklem Untergrund
      tones = $$('[data-tone]').map((el) => ({ y: topOf(el), dark: el.dataset.tone === 'dark' })).sort((a, b) => a.y - b.y);
      grad.setAttribute('y2', D); grad.replaceChildren();
      tones.forEach((t, i) => {
        const col = t.dark ? DARK : LIGHT, prev = i ? (tones[i - 1].dark ? DARK : LIGHT) : col;
        [[Math.max(0, t.y - 90), prev], [t.y + 90, col]].forEach(([y, c]) => { const st = document.createElementNS(NS, 'stop'); st.setAttribute('offset', Math.min(1, Math.max(0, y / D)).toFixed(5)); st.setAttribute('stop-color', c); grad.appendChild(st); });
      });
      // Knoten an jedem Kapitel
      nodesG.replaceChildren(); nodes = [];
      $$('[data-node]').forEach((el) => {
        const y = topOf(el) + (mob ? 40 : 110), dark = el.dataset.tone === 'dark';
        const g = document.createElementNS(NS, 'g'); g.setAttribute('class', 'th-node' + (dark ? ' on-dark' : ''));
        const c = document.createElementNS(NS, 'circle'); c.setAttribute('cx', gx); c.setAttribute('cy', y); c.setAttribute('r', mob ? 4 : 5.5);
        const tx = document.createElementNS(NS, 'text'); tx.setAttribute('x', gx - 16); tx.setAttribute('y', y + 4); tx.textContent = el.dataset.node;
        g.appendChild(c); g.appendChild(tx); nodesG.appendChild(g); nodes.push({ g, y });
      });
      lastL = -1; update();
    }
    function update() {
      queued = false;
      if (!K.length) return;
      const H = innerHeight, max = D - H;
      const prox = clamp(1 - (max - scrollY) / H);
      const key = reduced ? D : scrollY + H * 0.62 + prox * H * 0.38;
      let lo = 0, hi = K.length - 1;
      if (key >= K[hi]) lo = hi; else { while (hi - lo > 1) { const m = (lo + hi) >> 1; if (K[m] <= key) lo = m; else hi = m; } }
      const f = lo < K.length - 1 ? clamp((key - K[lo]) / Math.max(1e-6, K[lo + 1] - K[lo])) : 0;
      const j = Math.min(K.length - 1, lo + 1);
      const l = L[lo] + (L[j] - L[lo]) * f, x = X[lo] + (X[j] - X[lo]) * f, y = Y[lo] + (Y[j] - Y[lo]) * f;
      if (Math.abs(l - lastL) < 0.3) return;
      lastL = l;
      line.style.strokeDashoffset = (total - l).toFixed(1);
      head.setAttribute('cx', x.toFixed(1)); head.setAttribute('cy', y.toFixed(1));
      halo.setAttribute('cx', x.toFixed(1)); halo.setAttribute('cy', y.toFixed(1));
      let dark = true; tones.forEach((t) => { if (t.y <= y) dark = t.dark; });
      head.style.fill = dark ? '#EAF8FF' : LIGHT;
      nodes.forEach((n) => n.g.classList.toggle('is-lit', n.y <= key));
      footSun.classList.toggle('is-lit', l >= total - 4);
    }
    let rb = 0; const rebuild = (ms = 180) => { clearTimeout(rb); rb = setTimeout(build, ms); };
    build();
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    let lastW = innerWidth; addEventListener('resize', () => { if (innerWidth !== lastW || true) { lastW = innerWidth; rebuild(); } });
    addEventListener('load', () => rebuild(60));
    addEventListener('mem:layout', () => rebuild(160));
    addEventListener('mem:sun', () => rebuild(30));
    document.fonts && document.fonts.ready.then(() => rebuild(60));
    if ('ResizeObserver' in window) { let lastH = 0; new ResizeObserver(() => { const h = document.documentElement.scrollHeight; if (Math.abs(h - lastH) > 4) { lastH = h; rebuild(240); } }).observe(document.body); }
  }

  /* ── Header: blendet beim Runterscrollen aus, hell über hellen Sektionen ── */
  function initHeader() {
    const hdr = $('#hdr'), secs = $$('[data-tone]');
    if (!hdr) return;
    let lastY = scrollY, queued = false;
    const update = () => {
      queued = false;
      const y = scrollY;
      hdr.classList.toggle('is-solid', y > 40);
      if (!root.classList.contains('menu-open')) {
        if (y > lastY + 6 && y > innerHeight * 0.7) hdr.classList.add('is-hidden');
        else if (y < lastY - 6 || y < 120) hdr.classList.remove('is-hidden');
      }
      lastY = y;
      let onLight = false;
      secs.forEach((s) => { const r = s.getBoundingClientRect(); if (r.top <= 40 && r.bottom >= 40) onLight = s.dataset.tone === 'light'; });
      hdr.classList.toggle('on-light', onLight);
    };
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    addEventListener('mem:tone', update);
    update();
  }

  function initMenu() {
    const btn = $('.burger'), menu = $('#menu');
    if (!btn || !menu) return;
    const set = (open) => {
      btn.setAttribute('aria-expanded', open); menu.classList.toggle('is-open', open);
      menu.setAttribute('aria-hidden', !open); root.classList.toggle('menu-open', open);
      $('.sr', btn).textContent = open ? 'Menü schließen' : 'Menü öffnen';
      if (lenis) open ? lenis.stop() : lenis.start();
      if (open) $('#hdr').classList.remove('is-hidden');
    };
    btn.addEventListener('click', () => set(btn.getAttribute('aria-expanded') !== 'true'));
    $$('a', menu).forEach((a) => a.addEventListener('click', () => set(false)));
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.classList.contains('is-open')) { set(false); btn.focus(); } });
  }

  /* ── Ankerlinks weich anfahren; „… anfragen"-Links füllen das Formular vor ── */
  function initAnchors() {
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || a.classList.contains('skip')) return;
      const id = a.getAttribute('href'), t = id.length > 1 && $(id);
      if (!t) return;
      e.preventDefault();
      if (a.dataset.prefill) prefill(a.dataset.prefill);
      const top = Math.max(0, t.getBoundingClientRect().top + scrollY);
      if (lenis) lenis.scrollTo(top, { duration: 1.8 });
      else scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' });
    });
  }
  function prefill(value) {
    const form = $('#anfrage [data-ask]'); if (!form) return;
    const box = $$('input[name="leistung"]', form).find((i) => i.value === value);
    if (box) box.checked = true;
    form._go && form._go(0);
  }

  /* ── Versand beider Formulare: POST an CFG.formEndpoint, ohne Endpoint Demo-Modus ── */
  // Schutz im Browser (ersetzt nicht die Prüfung auf dem Server): Werte kürzen und von
  // Steuerzeichen befreien, Bot-Falle aus verstecktem Feld und Mindestzeit, nur HTTPS,
  // keine Cookies, kein Referrer, Abbruch nach 12 s.
  const T0 = Date.now();
  const LIMIT = { name: 80, telefon: 40, email: 120, plz: 10, nachricht: 2000 };
  const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u2028\u2029]/g, '').trim().slice(0, max);
  const cleanLead = (d) => {
    const o = {};
    Object.keys(d).forEach((k) => { const v = d[k]; o[k] = Array.isArray(v) ? v.slice(0, 12).map((x) => clean(x, 60)) : typeof v === 'boolean' ? v : clean(v, LIMIT[k] || 200); });
    return o;
  };
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  async function sendLead(data, trap) {
    // Bots füllen das versteckte Feld aus oder senden sofort ab: Sie sehen „Danke", es wird nichts verschickt.
    if (trap || Date.now() - T0 < 3000) { await pause(900); return true; }
    if (!CFG.formEndpoint) { await pause(900); return true; }
    if (!/^(https:\/\/|\/(?!\/))/.test(CFG.formEndpoint)) return false; // nur https oder Pfad auf derselben Seite
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(CFG.formEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cleanLead(data)), credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error', signal: ctl.signal });
      return r.ok;
    } catch (_) { return false; } finally { clearTimeout(timer); }
  }

  /* ── Leistungen: aktiver Schritt steuert das 3D-Modell ── */
  function initSteps() {
    const steps = $$('.step'); if (!steps.length) return;
    const name = $('#cap-name'), sub = $('#cap-sub'), dots = $$('#cap-dots i');
    let cur = -1, capT = 0;
    const set = (i) => {
      if (i === cur || i < 0) return; cur = i;
      steps.forEach((s, k) => s.classList.toggle('is-on', k === i));
      dots.forEach((d, k) => d.classList.toggle('is-on', k === i));
      const cap = name.closest('.caption'), delay = reduced || !root.classList.contains('gl') ? 0 : 1350;
      cap.classList.add('is-swap'); clearTimeout(capT);
      capT = setTimeout(() => { name.textContent = steps[i].dataset.name; sub.textContent = steps[i].dataset.sub; cap.classList.remove('is-swap'); }, delay);
      window.__memStep = i;
      dispatchEvent(new CustomEvent('mem:step', { detail: i }));
    };
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) set(steps.indexOf(e.target)); }), { rootMargin: '-48% 0px -48% 0px' });
    steps.forEach((s) => io.observe(s));
    set(0);
    const sw = $('#light-switch');
    window.__memLights = true;
    if (sw) sw.addEventListener('click', () => {
      const on = sw.getAttribute('aria-pressed') !== 'true';
      sw.setAttribute('aria-pressed', String(on));
      $('.switch__txt', sw).textContent = on ? 'Licht im Modell: an' : 'Licht im Modell: aus';
      window.__memLights = on;
      dispatchEvent(new CustomEvent('mem:lights', { detail: on }));
    });
  }

  /* ── Anfrage in zwei Schritten (alle Formulare der Seite): Bereich antippen, dann Name und Kontakt ── */
  function initAsk() {
    $$('[data-ask]').forEach((form) => {
      const steps = $$('.ask__step', form), bars = $$('.ask__prog i', form);
      const next = $('[data-next]', form), back = $('[data-back]', form), send = $('[data-send]', form);
      const boxes = $$('input[name="leistung"]', form), name = $('input[name="name"]', form), contact = $('input[name="kontakt"]', form);
      const msg = $('textarea[name="nachricht"]', form), consent = $('input[name="datenschutz"]', form), trap = $('input[name="website"]', form);
      const errEl = $('.ask__err', form), done = $('.ask__done', form), call = $('.ask__call', form);
      let cur = 0;
      const show = (i, dir, focus = true) => {
        steps.forEach((st, k) => { const on = k === i; st.classList.toggle('is-off', !on); st.classList.toggle('is-enter', on && !reduced); st.style.setProperty('--dir', dir); st.disabled = !on; });
        bars.forEach((b, k) => b.classList.toggle('is-on', k <= i));
        cur = i; if (focus) $('.ask__title', steps[i]).focus({ preventScroll: true });
      };
      form._go = (i) => { if (done.hidden) show(i, -1, false); };
      steps.forEach((st, k) => { st.disabled = k !== 0; });
      const picked = () => boxes.filter((b) => b.checked).map((b) => b.value);
      const parse = () => {
        const v = contact.value.trim(), at = v.includes('@');
        return { v, at, mail: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), tel: !at && /^[\d\s()+\/-]+$/.test(v) && v.replace(/\D/g, '').length >= 6 };
      };
      const check = () => {
        const c = parse(), nameOk = name.value.trim().length > 1, reach = c.mail || c.tel;
        name.setAttribute('aria-invalid', String(!nameOk)); contact.setAttribute('aria-invalid', String(nameOk && !reach));
        let m = '';
        if (!nameOk) m = 'Bitte geben Sie Ihren Namen an.';
        else if (!reach) m = c.at ? 'Die E-Mail-Adresse scheint unvollständig zu sein.' : 'Bitte hinterlassen Sie eine Telefonnummer oder E-Mail-Adresse.';
        else if (!consent.checked) m = 'Bitte bestätigen Sie den Hinweis zum Datenschutz.';
        errEl.textContent = m; return !m;
      };
      // Zahl der gewählten Bereiche am Button
      const count = () => { const n = picked().length; next.dataset.count = n ? String(n) : ''; };
      form.addEventListener('change', (e) => { if (e.target.name === 'leistung') count(); else if (cur === 1 && errEl.textContent) check(); });
      next.addEventListener('click', () => show(1, 1));
      back.addEventListener('click', () => show(0, -1));
      // Enter im ersten Schritt führt weiter statt abzuschicken
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (cur === 0) { show(1, 1); return; }
        if (!check()) return;
        const c = parse();
        const data = { quelle: form.dataset.quelle || 'Webseite', bereich: form.dataset.bereich || '', leistungen: picked(), name: name.value.trim(), telefon: c.tel ? c.v : '', email: c.mail ? c.v : '', nachricht: msg ? msg.value : '', datenschutz: true };
        send.disabled = true; form.classList.add('is-sending');
        const ok = await sendLead(data, trap ? trap.value : '');
        send.disabled = false; form.classList.remove('is-sending');
        if (!ok) { errEl.textContent = 'Das hat leider nicht geklappt. Bitte rufen Sie uns an (04402 5959800) oder schreiben Sie an anfragen@mem-rastede.de.'; return; }
        steps.forEach((st) => { st.classList.add('is-off'); st.classList.remove('is-enter'); st.disabled = true; });
        bars.forEach((b) => b.classList.add('is-on'));
        const first = data.name.split(/\s+/)[0];
        $('[data-first]', done).textContent = first ? ', ' + first : '';
        $('[data-demo]', done).hidden = !!CFG.formEndpoint;
        if (call) call.style.visibility = 'hidden';
        done.hidden = false; done.classList.toggle('is-enter', !reduced);
        $('.ask__thanks', done).focus({ preventScroll: true });
      });
    });
  }

  /* ── Wechsel zwischen Startseite und Bereichen: Vorhang im Farbton des Ziels, dann laden ── */
  const TONE = { pv: '#07131E', nb: '#EDF2F5', start: '#07131E' };
  function leaveTo(href, to, delay) {
    try { sessionStorage.setItem('mem:via', to); } catch (_) {}
    const veil = $('#veil');
    if (reduced || !veil) { location.href = href; return; }
    veil.style.background = TONE[to] || TONE.pv;
    veil.classList.add('is-in');
    setTimeout(() => { location.href = href; }, delay || 560);
  }
  function initVia() {
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[data-via]');
      if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || a.closest('.doors')) return;
      e.preventDefault();
      if (a.dataset.via === page) { if (lenis) lenis.scrollTo(0, { duration: 1.6 }); else scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); return; }
      leaveTo(a.href, a.dataset.via);
    });
    // Zurück-Taste (Seite aus dem Cache): Vorhang und Türen zurücksetzen
    addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      const veil = $('#veil'); veil && veil.classList.remove('is-in');
      const d = $('.doors'); if (d) { d.classList.remove('is-leaving'); $$('.door', d).forEach((x) => x.classList.remove('is-chosen')); dispatchEvent(new CustomEvent('mem:door', { detail: null })); }
    });
  }

  /* ── Startseite: zwei Türen. Hover weckt die Szene dahinter, Klick öffnet die Tür ganz ── */
  function initDoors() {
    const wrap = $('.doors'); if (!wrap) return;
    const doors = $$('.door', wrap), hov = matchMedia('(hover: hover) and (pointer: fine)').matches;
    // Kopfzeile der Startseite verschwindet unterhalb der Türen
    let away = null; const onScroll = () => { const a = scrollY > innerHeight * 0.55; if (a !== away) { away = a; root.classList.toggle('start-away', a); } };
    addEventListener('scroll', onScroll, { passive: true }); onScroll();
    let cur = null, leaving = false;
    const set = (k) => { if (k === cur || leaving) return; cur = k; wrap.dataset.hover = k || ''; dispatchEvent(new CustomEvent('mem:door', { detail: k })); };
    doors.forEach((d) => {
      const k = d.dataset.door;
      if (hov) { d.addEventListener('pointerenter', () => set(k)); d.addEventListener('pointerleave', () => set(null)); }
      d.addEventListener('focus', () => set(k));
      d.addEventListener('blur', () => { if (!hov) return; set(null); });
      d.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
        e.preventDefault(); if (leaving) return;
        set(k); leaving = true;
        wrap.classList.add('is-leaving'); d.classList.add('is-chosen');
        if (lenis) lenis.stop();
        if (reduced) return leaveTo(d.href, k);
        setTimeout(() => leaveTo(d.href, k, 420), 820);
      });
    });
  }

  /* ── Neubau: Kapitel der Bauphasen folgen dem Scrollfortschritt ── */
  function initBuild() {
    const sec = $('#bauphasen'); if (!sec) return;
    const chaps = $$('.chap', sec), rail = $$('.build__rail li', sec);
    const C = (sec.dataset.chapters || '0.25,0.42,0.58,0.75,0.92').split(',').map(Number);
    let cur = -2, dusk = null, queued = false;
    const update = () => {
      queued = false;
      const r = sec.getBoundingClientRect(), end = r.bottom + scrollY - innerHeight;
      const P = clamp(scrollY / Math.max(1, end));
      // sichtbares Kapitel (nur nahe seiner Mitte) und erreichte Phase für die Leiste
      let idx = -1, reached = -1;
      C.forEach((c, i) => { if (Math.abs(P - c) <= 0.075 || (i === C.length - 1 && P > c)) idx = i; if (P >= c - 0.075) reached = i; });
      const key = idx * 10 + reached;
      if (key !== cur) {
        cur = key;
        chaps.forEach((el, i) => el.classList.toggle('is-on', i === idx));
        rail.forEach((li, i) => { li.classList.toggle('is-on', i <= reached); li.classList.toggle('is-cur', i === idx); });
      }
      sec.style.setProperty('--p', clamp((P - C[0] + 0.07) / (C[C.length - 1] - C[0] + 0.07)).toFixed(4));
      const d = P > C[C.length - 1] - 0.045;
      if (d !== dusk) { dusk = d; sec.classList.toggle('is-dusk', d); root.classList.toggle('nb-dusk', d); sec.dataset.tone = d ? 'dark' : 'light'; dispatchEvent(new CustomEvent('mem:tone')); }
    };
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    addEventListener('resize', update);
    update();
  }

  /* ── Footer-Sonne ohne Energielinie: geht auf, sobald der Horizont im Bild ist ── */
  function initFootSun() {
    if ($('#thread')) return;
    const s = $('#foot-sun'), h = s && s.parentElement; if (!h || !('IntersectionObserver' in window)) { s && s.classList.add('is-lit'); return; }
    new IntersectionObserver((es) => es.forEach((e) => s.classList.toggle('is-lit', e.isIntersecting)), { threshold: 0.45 }).observe(h);
  }

  function initQuickbar() {
    const bar = $('#qbar'), hero = $('.hero, .nbhero'), contact = $('#anfrage');
    if (!bar || !hero || !contact) return;
    const update = () => { const h = hero.getBoundingClientRect(), c = contact.getBoundingClientRect(); bar.classList.toggle('is-on', h.bottom < innerHeight * 0.4 && c.top > innerHeight * 0.6); };
    addEventListener('scroll', update, { passive: true }); update();
  }

  function initLenis() {
    if (!window.Lenis || !fine || innerWidth < 1024) return;
    lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.95 });
    root.classList.add('lenis');
    lenis.on('scroll', ST.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
    window.__memLenis = lenis;
  }

  function splitWords(el) {
    if (el._words) return el._words;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [], words = [];
    while (w.nextNode()) nodes.push(w.currentNode);
    nodes.forEach((n) => {
      if (!n.nodeValue.trim()) return;
      const f = document.createDocumentFragment();
      n.nodeValue.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) return f.appendChild(document.createTextNode(part));
        const m = document.createElement('span'); m.className = 'rv-m';
        const i = document.createElement('span'); i.className = 'rv-i'; i.textContent = part;
        m.appendChild(i); f.appendChild(m); words.push(i);
      });
      n.parentNode.replaceChild(f, n);
    });
    return (el._words = words);
  }
  function initReveal() {
    $$('[data-reveal]').forEach((el) => {
      const words = splitWords(el);
      gsap.fromTo(words, { yPercent: 112 }, { yPercent: 0, duration: 1.3, stagger: 0.04, scrollTrigger: { trigger: el, start: 'top 88%', once: true } });
    });
    $$('[data-fade]').forEach((el) => gsap.fromTo(el, { opacity: 0, y: 22 }, { opacity: 1, y: 0, duration: 1.2, scrollTrigger: { trigger: el, start: 'top 90%', once: true } }));
    $$('[data-stagger]').forEach((el) => gsap.fromTo(el.children, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 1.1, stagger: 0.08, clearProps: 'transform', scrollTrigger: { trigger: el, start: 'top 90%', once: true } }));
  }
  function initHeroExit() {
    if ($('.hero')) {
      const tl = gsap.timeline({ scrollTrigger: { trigger: '.hero', start: 'top top', end: '70% top', scrub: true } });
      tl.fromTo('.hero__copy', { y: 0, opacity: 1 }, { y: -100, opacity: 0, ease: 'none', duration: 1 }, 0);
      // Die Schnellanfrage bleibt lesbar, solange man in ihr tippt: am Handy gar nicht, am Desktop erst spät ausblenden
      if (innerWidth >= 900 && $('.hero .ask')) tl.fromTo('.hero .ask', { y: 0, opacity: 1 }, { y: -60, opacity: 0, ease: 'none', duration: 0.55 }, 0.45);
    }
    if ($('.nbhero')) {
      const tl = gsap.timeline({ scrollTrigger: { trigger: '.nbhero', start: 'top top', end: '75% top', scrub: true } });
      tl.fromTo('.nbhero__copy', { y: 0, opacity: 1 }, { y: -90, opacity: 0, ease: 'none', duration: 1 }, 0);
      tl.fromTo('.nbhero__hint', { opacity: 1 }, { opacity: 0, ease: 'none', duration: 0.3 }, 0);
    }
  }
  function initProcess() {
    const list = $('#proc'); if (!list) return;
    const items = $$('li:not(.proc__line)', list);
    ST.create({ trigger: list, start: 'top 75%', end: 'bottom 60%', scrub: 0.6,
      onUpdate: (s) => { list.style.setProperty('--p', s.progress.toFixed(4)); items.forEach((li, i) => li.classList.toggle('is-lit', s.progress >= i / (items.length - 1) - 0.001)); } });
  }
})();
