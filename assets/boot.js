  /* Motion-Vertrag: js sofort, reduced nach Systemeinstellung, ready spätestens nach 5 s */
  (function (d) {
    d.classList.add('js'); d.lang = 'de';
    // Nicht in fremden Rahmen anzeigen (Schutz vor Clickjacking). Beim eigenen Hosting zusätzlich per Header frame-ancestors.
    try { if (window.top !== window.self) d.classList.add('framed'); } catch (e) { d.classList.add('framed'); }
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) d.classList.add('reduced');
    // Wechsel zwischen den Bereichen: kein zweiter Ladebildschirm, die Seite blendet aus dem Farbton der Tür auf
    try { var v = sessionStorage.getItem('mem:via'); if (v) { sessionStorage.removeItem('mem:via'); if (v === d.getAttribute('data-page')) d.classList.add('via'); } } catch (e) {}
    setTimeout(function () { d.classList.add('ready'); }, 5000);
  })(document.documentElement);
