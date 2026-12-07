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

  scene('loader', initLoader);
  scene('thread', initThread);
  scene('header', initHeader);
  scene('menu', initMenu);
  scene('anchors', initAnchors);
  scene('quick', initQuick);
  scene('steps', initSteps);
  scene('form', initForm);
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
      const qc = !mob && $('#qform');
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
    const hdr = $('#hdr'), light = $$('[data-tone="light"]');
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
      light.forEach((s) => { const r = s.getBoundingClientRect(); if (r.top <= 40 && r.bottom >= 40) onLight = true; });
      hdr.classList.toggle('on-light', onLight);
    };
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    update();
  }

  function initMenu() {
    const btn = $('.burger'), menu = $('#menu');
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
    const box = $$('input[name="leistung"]').find((i) => i.value === value);
    if (box) box.checked = true;
    window.__memFormGo && window.__memFormGo(0);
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

  /* ── Schnellanfrage im Hero: Bereich antippen, Name und Telefon oder E-Mail, fertig ── */
  function initQuick() {
    const form = $('#qform'); if (!form) return;
    const steps = $$('.qstep', form), bars = $$('#q-prog i', form), count = $('#q-count');
    const next = $('#q-next'), back = $('#q-back'), send = $('#q-send'), badge = $('#q-badge');
    const boxes = $$('input[name="q-leistung"]', form), name = $('#q-name'), contact = $('#q-contact'), consent = $('#q-consent');
    let cur = 0;
    const err = (i, msg) => { $('.qerr', steps[i]).textContent = msg || ''; };
    const show = (i, dir) => {
      steps.forEach((st, k) => { const on = k === i; st.classList.toggle('is-off', !on); st.classList.toggle('is-enter', on && !reduced); st.style.setProperty('--dir', dir); });
      bars.forEach((b, k) => b.classList.toggle('is-on', k <= i)); count.textContent = (i + 1) + '/2';
      cur = i; $('.qstep__title', steps[i]).focus({ preventScroll: true });
    };
    const picked = () => boxes.filter((b) => b.checked).map((b) => b.value);
    const parse = () => {
      const v = contact.value.trim(), at = v.includes('@');
      return { v, at, mail: /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v), tel: !at && /^[\d\s()+\/-]+$/.test(v) && v.replace(/\D/g, '').length >= 6 };
    };
    const check = () => {
      const c = parse(), nameOk = name.value.trim().length > 1, reach = c.mail || c.tel;
      name.setAttribute('aria-invalid', String(!nameOk)); contact.setAttribute('aria-invalid', String(nameOk && !reach));
      let msg = '';
      if (!nameOk) msg = 'Bitte geben Sie Ihren Namen an.';
      else if (!reach) msg = c.at ? 'Die E-Mail-Adresse scheint unvollständig zu sein.' : 'Bitte hinterlassen Sie eine Telefonnummer oder E-Mail-Adresse.';
      else if (!consent.checked) msg = 'Bitte bestätigen Sie den Hinweis zum Datenschutz.';
      err(1, msg); return !msg;
    };
    form.addEventListener('change', (e) => {
      if (e.target.name === 'q-leistung') { const n = picked().length; badge.textContent = n; badge.hidden = !n; if (n) err(0, ''); }
      else if (cur === 1 && $('.qerr', steps[1]).textContent) check();
    });
    next.addEventListener('click', () => { if (!picked().length) { err(0, 'Bitte wählen Sie mindestens einen Bereich.'); return; } err(0, ''); show(1, 1); });
    back.addEventListener('click', () => show(0, -1));
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (cur === 0) { next.click(); return; }
      if (!check()) return;
      const c = parse();
      const data = { quelle: 'Schnellanfrage Startseite', leistungen: picked(), name: name.value.trim(), telefon: c.tel ? c.v : '', email: c.mail ? c.v : '', datenschutz: true };
      send.disabled = true; form.classList.add('is-sending');
      const ok = await sendLead(data, $('#q-website').value);
      send.disabled = false; form.classList.remove('is-sending');
      if (!ok) { err(1, 'Das hat leider nicht geklappt. Bitte rufen Sie uns an (04402 5959800) oder schreiben Sie an info@mem-rastede.de.'); return; }
      steps.forEach((st) => { st.classList.add('is-off'); st.classList.remove('is-enter'); });
      bars.forEach((b) => b.classList.add('is-on')); count.textContent = '✓';
      const first = data.name.split(/\s+/)[0];
      $('#q-done-name').textContent = first ? ', ' + first : '';
      $('#q-demo').hidden = !!CFG.formEndpoint; $('#q-morep').style.visibility = 'hidden';
      const done = $('#q-done'); done.hidden = false; done.classList.toggle('is-enter', !reduced);
      $('#q-done-h').focus({ preventScroll: true });
    });
    // „Zum ausführlichen Formular" nimmt Auswahl, Name und Kontakt mit
    $('#q-more').addEventListener('click', () => {
      const vals = picked(), c = parse();
      $$('input[name="leistung"]').forEach((i) => { if (vals.includes(i.value)) i.checked = true; });
      if (name.value.trim()) $('#f-name').value = name.value.trim();
      if (c.tel) $('#f-tel').value = c.v;
      if (c.mail) $('#f-mail').value = c.v;
      if (consent.checked) $('#f-consent').checked = true;
      window.__memFormGo && window.__memFormGo(0);
    });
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
    sw.addEventListener('click', () => {
      const on = sw.getAttribute('aria-pressed') !== 'true';
      sw.setAttribute('aria-pressed', String(on));
      $('.switch__txt', sw).textContent = on ? 'Licht im Modell: an' : 'Licht im Modell: aus';
      window.__memLights = on;
      dispatchEvent(new CustomEvent('mem:lights', { detail: on }));
    });
  }

  /* ── Anfrageformular in drei Schritten ── */
  function initForm() {
    const form = $('#form'); if (!form) return;
    const steps = $$('.fstep', form), prog = $$('.fprog__item', form), bar = $('.fprog', form);
    const back = $('#f-back'), next = $('#f-next'), submit = $('#f-submit'), nav = $('#fnav');
    let cur = 0;
    const show = (i, dir = 1, focus = true) => {
      steps.forEach((s, k) => { const on = k === i; s.hidden = !on; s.classList.toggle('is-enter', on && !reduced); s.style.setProperty('--dir', dir); });
      prog.forEach((p, k) => { p.classList.toggle('is-on', k <= i); p.classList.toggle('is-cur', k === i); });
      back.hidden = i === 0; next.hidden = i === steps.length - 1; submit.hidden = i !== steps.length - 1;
      cur = i;
      if (focus) { const t = $('.fstep__title', steps[i]); t && t.focus({ preventScroll: true }); }
    };
    window.__memFormGo = (i) => { if ($('#f-done').hidden) show(i, -1, false); };
    const err = (fs, msg) => { $('.ferr', fs).textContent = msg || ''; };
    const validate = (i) => {
      const fs = steps[i];
      if (i === 0) { const ok = $$('input[name="leistung"]:checked', fs).length > 0; err(fs, ok ? '' : 'Bitte wählen Sie mindestens einen Bereich aus.'); return ok; }
      if (i === 1) {
        const plz = $('#f-plz'), v = plz.value.trim(), ok = !v || /^\d{5}$/.test(v);
        plz.setAttribute('aria-invalid', String(!ok)); err(fs, ok ? '' : 'Die Postleitzahl hat fünf Ziffern.'); return ok;
      }
      const name = $('#f-name'), tel = $('#f-tel'), mail = $('#f-mail');
      const nameOk = name.value.trim().length > 1, telOk = tel.value.replace(/\D/g, '').length >= 6;
      const mv = mail.value.trim(), mailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mv), mailBad = mv && !mailOk;
      const reach = telOk || mailOk, consent = $('#f-consent').checked;
      name.setAttribute('aria-invalid', String(!nameOk));
      mail.setAttribute('aria-invalid', String(!!mailBad || (!reach && !tel.value)));
      tel.setAttribute('aria-invalid', String(!reach && !mv));
      let msg = '';
      if (!nameOk) msg = 'Bitte geben Sie Ihren Namen an.';
      else if (mailBad) msg = 'Die E-Mail-Adresse scheint unvollständig zu sein.';
      else if (!reach) msg = 'Bitte hinterlassen Sie eine Telefonnummer oder eine E-Mail-Adresse.';
      else if (!consent) msg = 'Bitte bestätigen Sie den Hinweis zum Datenschutz.';
      err(fs, msg); return !msg;
    };
    next.addEventListener('click', () => { if (validate(cur)) show(cur + 1, 1); });
    back.addEventListener('click', () => show(cur - 1, -1));
    form.addEventListener('change', () => { if ($('.ferr', steps[cur]).textContent) validate(cur); });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (cur < steps.length - 1) { if (validate(cur)) show(cur + 1, 1); return; }
      if (!validate(cur)) return;
      const fd = new FormData(form);
      const data = { quelle: 'Anfrageformular', leistungen: fd.getAll('leistung'), objekt: fd.get('objekt') || '', vorhaben: fd.get('vorhaben') || '', plz: fd.get('plz') || '', zeitraum: fd.get('zeitraum') || '', name: fd.get('name'), telefon: fd.get('telefon'), email: fd.get('email'), nachricht: fd.get('nachricht'), datenschutz: true };
      submit.disabled = true; form.classList.add('is-sending');
      const ok = await sendLead(data, $('#f-website').value);
      submit.disabled = false; form.classList.remove('is-sending');
      if (!ok) { err(steps[cur], 'Das hat leider nicht geklappt. Bitte rufen Sie uns an (04402 5959800) oder schreiben Sie an info@mem-rastede.de.'); return; }
      steps.forEach((s) => (s.hidden = true)); nav.hidden = true; bar.hidden = true;
      const first = String(data.name).trim().split(/\s+/)[0];
      $('#f-done-name').textContent = first ? ', ' + first : '';
      const sum = $('#f-sum'); sum.replaceChildren();
      [...data.leistungen, data.objekt, data.vorhaben, data.plz].filter(Boolean).forEach((t) => { const li = document.createElement('li'); li.textContent = t; sum.appendChild(li); });
      $('#f-demo').hidden = !!CFG.formEndpoint;
      const done = $('#f-done'); done.hidden = false; done.classList.add('is-enter');
      $('#f-done-h').focus({ preventScroll: true });
    });
  }

  function initQuickbar() {
    const bar = $('#qbar'), hero = $('.hero'), contact = $('#anfrage');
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
    const tl = gsap.timeline({ scrollTrigger: { trigger: '.hero', start: 'top top', end: '70% top', scrub: true } });
    tl.fromTo('.hero__copy', { y: 0, opacity: 1 }, { y: -100, opacity: 0, ease: 'none', duration: 1 }, 0);
    // Die Schnellanfrage bleibt lesbar, solange man in ihr tippt: am Handy gar nicht, am Desktop erst spät ausblenden
    if (innerWidth >= 900) tl.fromTo('.qcard', { y: 0, opacity: 1 }, { y: -60, opacity: 0, ease: 'none', duration: 0.55 }, 0.45);
  }
  function initProcess() {
    const list = $('#proc'); if (!list) return;
    const items = $$('li:not(.proc__line)', list);
    ST.create({ trigger: list, start: 'top 75%', end: 'bottom 60%', scrub: 0.6,
      onUpdate: (s) => { list.style.setProperty('--p', s.progress.toFixed(4)); items.forEach((li, i) => li.classList.toggle('is-lit', s.progress >= i / (items.length - 1) - 0.001)); } });
  }
})();
