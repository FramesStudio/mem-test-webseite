/* =====================================================================
   MEM · Bildqualität nach Leistung
   Alle WebGL-Bühnen einer Seite melden sich hier an. Läuft die Seite
   spürbar unter 50 Bildern pro Sekunde, wird die Auflösung in kleinen
   Stufen gesenkt; hat das Gerät wieder Luft, geht sie langsam hoch.
   So bleibt das Scrollen flüssig, auch auf schwächeren Laptops und Handys.
   ===================================================================== */
const mobile = Math.min(screen.width, screen.height) < 820 || innerWidth < 900;
const DPR = Math.max(1, devicePixelRatio || 1);
// Obergrenze: am Desktop 1,5 (Retina bleibt scharf genug, kostet aber nur die Hälfte), am Handy 1,35
const MAX = Math.min(DPR, mobile ? 1.35 : 1.5);
const MIN = mobile ? 0.8 : Math.min(1, MAX);
const SLOW = 21;      // ms: darüber gilt ein Bild als zu langsam (~48 fps)
const FAST = 14.5;    // ms: darunter ist Luft für mehr Auflösung (~69 fps)

const list = new Set();
let pr = MAX, ema = 16.7, last = 0, cool = 2500, calm = 0;

export const quality = {
  get ratio() { return pr; },
  register(renderer) { list.add(renderer); renderer.setPixelRatio(pr); return pr; },
  // Einmal pro Bild aufrufen (mehrere Schleifen im selben Bild zählen nur einmal)
  tick(now) {
    if (now === last) return;
    const dt = now - last; last = now;
    if (document.hidden || dt <= 0 || dt > 200 || window.__memClock != null) return;
    ema += (dt - ema) * 0.06;
    cool -= dt;
    if (cool > 0) return;
    if (ema > SLOW && pr > MIN) { pr = Math.max(MIN, Math.round((pr - 0.2) * 100) / 100); apply(); cool = 1600; calm = 0; }
    else if (ema < FAST && pr < MAX) { calm += dt; if (calm > 5000) { pr = Math.min(MAX, Math.round((pr + 0.15) * 100) / 100); apply(); cool = 3000; calm = 0; } }
    else calm = 0;
  },
};
function apply() { list.forEach((r) => { try { r.setPixelRatio(pr); } catch (_) {} }); }
window.__memQuality = quality;
