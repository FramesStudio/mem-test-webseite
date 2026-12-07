  /* Motion-Vertrag: js sofort, reduced nach Systemeinstellung, ready spätestens nach 5 s */
  (function (d) {
    d.classList.add('js'); d.lang = 'de';
    // Nicht in fremden Rahmen anzeigen (Schutz vor Clickjacking). Beim eigenen Hosting zusätzlich per Header frame-ancestors.
    try { if (window.top !== window.self) d.classList.add('framed'); } catch (e) { d.classList.add('framed'); }
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) d.classList.add('reduced');
    setTimeout(function () { d.classList.add('ready'); }, 5000);
  })(document.documentElement);
