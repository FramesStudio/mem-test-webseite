# Fremde Bibliotheken und Schrift

Alle Dateien liegen lokal im Projekt. Die Seite lädt nichts von fremden Servern.
Vor dem Einbinden wurde jede Datei mit der offiziellen Prüfsumme des Anbieters abgeglichen (7. Dezember 2026).

| Datei | Version | Quelle | Prüfsumme (geprüft gegen) | Lizenz |
|---|---|---|---|---|
| `three/three.module.min.js` | three.js r160 (0.160.0) | npm über jsDelivr | sha256 `PmkKx9GAsKrfCJG+o57sZD4p4tPnXJmxholRhmX2m6Y=` (jsDelivr-Paketdaten) | MIT, `three/LICENSE` |
| `three/addons/RoomEnvironment.js` | 0.160.0 | `examples/jsm/environments/` | sha256 `4h9Bt+8gFvKYSl0nhQtC3/p5emoZShOOKIsGV212Wns=` vor der Anpassung | MIT |
| `three/addons/RoundedBoxGeometry.js` | 0.160.0 | `examples/jsm/geometries/` | sha256 `0grq9wd8RZqNlS0hVzjXtE+6AoRAu4YthLYio08MgLs=` vor der Anpassung | MIT |
| `gsap/gsap.min.js` | GSAP 3.12.5 | cdnjs | sha512 laut cdnjs-SRI | GreenSock Standard License (siehe Dateikopf) |
| `gsap/ScrollTrigger.min.js` | GSAP 3.12.5 | cdnjs | sha512 laut cdnjs-SRI | GreenSock Standard License (siehe Dateikopf) |
| `lenis/lenis.min.js` | Lenis 1.1.13 | npm über unpkg | sha256 `spWPFC+DLw1eVHze935vrfzha+pgmC/Iu/UDlaJDnfg=` (jsDelivr-Paketdaten) | MIT, `lenis/LICENSE` |
| `../fonts/switzer-*.woff2` | Switzer 300, 400, 500, 600 | Fontshare (Indian Type Foundry) | | ITF Free Font License |

**Einzige Änderung an fremdem Code:** In den beiden three.js-Addons ist die Importzeile `from 'three'` durch `from '../three.module.min.js'` ersetzt. Dadurch braucht die Seite keine Importmap (die wäre ein Inline-Skript und würde die CSP aufweichen).

Aktualisieren: neue Datei laden, Prüfsumme gegen die Angaben von jsDelivr oder cdnjs vergleichen, hier eintragen.
