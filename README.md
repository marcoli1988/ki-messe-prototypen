# KI-Messe-Prototypen

Spielbare Konzept-Prototypen für einen Messestand rund um die Unterweisung „KI-Anwendungen im Unternehmen“.

**▶ Direkt anspielen:** https://marcoli1988.github.io/ki-messe-prototypen/

Läuft im Browser auf Handy, Tablet und Desktop. Keine Installation, keine Anmeldung, offline-fähig.

## Runde 2 · Story & Wow (3–8 Min.)
| # | Spiel | Genre | Twist |
|---|---|---|---|
| 1 | [Freitag, 16:47](v2/1-freitag-1647/) | Point & Click | Montag 8:12: Schlagzeilen, Rückspulen, Bußgeldbescheid |
| 2 | [Shadow AI Invasion](v2/2-shadow-ai-invasion/) | Tower Defense | Welle 5 kommt von innen |
| 3 | [Agentic](v2/3-agentic/) | Incremental | Absturz und Neustart mit Leitplanken |
| 4 | [Vertrau mir!](v2/4-vertrau-mir/) | Jump & Run | Die KI-Begleiterin halluziniert Plattformen |
| 5 | [Agent League](v2/5-agent-league/) | Asynchroner Autobattler | Audit findet jede fehlende Leitplanke |
| 6 | [Unbemerkt](v2/6-unbemerkt/) | Stealth | „6 Monate später“: alle sind geschult |
| 7 | [PHANTOM.exe](v2/7-phantom/) | Hacking-Rätsel | Seitenwechsel + Sicherheitsfragen-Reveal |
| 8 | [WIR SIND DIE KI](v2/8-wir-sind-die-ki/) | Party-Spiel (ganzer Stand) | Besucher:innen sind das Sprachmodell – Halluzination live |
| 9 | [PERFECT MATCH](v2/9-perfect-match/) | Assessment-Satire (solo) | KI-Recruiterin urteilt aus deinem Spielverhalten – Einspruch & Bias aufdecken |

## Runde 1 · Schnell & Highscore (60–90 Sek.)
[Hilfe oder Haftung?](1-hilfe-oder-haftung/) · [Daten-Firewall](2-daten-firewall/) · [Halluzinations-Detektiv](3-halluzinations-detektiv/) · [KI-Beauftragte:r](4-ki-beauftragte/)

## Neuauflage: Hilfe oder Haftung? PRO (Phase 2)
[Spielen](hoh-pro/) · Quellcode (Vite + TypeScript + GSAP): [`games/hilfe-oder-haftung/`](games/hilfe-oder-haftung/) – Build mit `npm run build` landet in `hoh-pro/`. Kartendaten zum Redigieren: [`cards.json`](games/hilfe-oder-haftung/src/data/cards.json).

## Neuauflage: KI-Beauftragte:r für 90 Sekunden PRO
[Spielen](kib-pro/) · Quellcode (Vite + TypeScript + GSAP): [`games/ki-beauftragte/`](games/ki-beauftragte/) – Build mit `npm run build` landet in `kib-pro/`. Anfragen zum Redigieren: [`requests.json`](games/ki-beauftragte/src/data/requests.json).

## KI-Beauftragte:r für 90 Sekunden – Desktop-Variante
[Spielen](kib-desktop/) · Gleiche Inhalte, andere Mechanik: virtueller Arbeitsplatz mit Chat, E-Mail und Anrufen, mehrere Anfragen gleichzeitig. Quellcode: [`games/ki-beauftragte-desktop/`](games/ki-beauftragte-desktop/) – Build mit `npm run build` landet in `kib-desktop/`.

## Hinweise
- **Prototyp-Stand:** Alle Inhalte, insbesondere rechtliche Angaben (EU AI Act, DSGVO, Bußgelder), sind Entwürfe und müssen von Compliance/Legal geprüft werden.
- Fiktive Firma „Musterfirma GmbH“, fiktive Personen und Behörden.
- Keine Tracking- oder Netzwerkaufrufe. Highscores (Runde 1) und die Agent-League-Liga liegen nur im localStorage des Geräts; PHANTOM.exe speichert keine Eingaben.
- Testparameter für schnelles Springen stehen jeweils im Code-Kopf der Spiele (z. B. `?level=`, `?twist=1`, `?end=1`).

## Lokal starten
```
python -m http.server 8765
```
im Repo-Ordner, dann http://localhost:8765 öffnen.
