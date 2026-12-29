# KI-Beauftragte:r für 90 Sekunden – Messe-Spiel (PRO)

Entscheidungsspiel von Lecturio zur Unterweisung **„KI-Anwendungen im Unternehmen“** und zur Führungskräfte-Version **„KI-Verordnung“**.
Neuauflage des ersten Prototyps (`prototypes/4-ki-beauftragte`) auf dem technischen und gestalterischen Stand von „Hilfe oder Haftung?“ PRO:
Lecturio-Stil mit offiziellem Logo, Noto Sans, Linien-Icons statt Emojis, Effekte, Ton, lokale Bestenliste. Läuft offline, ohne Tracking.

> **Prototyp – Inhalte sind Entwürfe und müssen fachlich (Compliance/Legal) geprüft werden.**

## Spielprinzip

Du bist für eine Schicht von 90 Sekunden KI-Beauftragte:r der Musterfirma GmbH. Kolleg:innen schicken Anfragen, du entscheidest:

| Entscheidung | Wischen | Taste | Button |
|---|---|---|---|
| Verbieten | nach links | ← oder 1 | links |
| Mit Auflage | nach oben | ↑ oder 2 | Mitte |
| Freigeben | nach rechts | → oder 3 | rechts |

- **Zwei Anzeigen:** Compliance und Produktivität (0–100, Start 60). Fällt eine auf 0, endet die Schicht sofort (Bußgeld bzw. Stillstand).
- **Geduld:** Jede Anfrage hat einen Ring um das Profilbild (12 s, sinkt bis 8 s). Läuft er ab, macht es die Person einfach selbst – das zählt wie eine Freigabe ohne Punkte.
- **Punkte:** 100 je optimaler Entscheidung plus bis zu 50 für Tempo, mal Serien-Multiplikator (×1 bis ×4, +1 je 3 richtige in Folge).
- **Balance:** Stehen beide Anzeigen bei mindestens 70, zählen Punkte doppelt.
- **Eilanfragen** (6 s, +50 Punkte) und **Chefsachen** (Geschäftsführung: Punkte ×2, Wirkung auf die Anzeigen ×1,5).
- **Ereignisse:** nach 30 s der Quartalsbericht (Produktivität ≥ 50 → +200), nach 60 s die Stichprobe der Aufsicht (Compliance ≥ 50 → +300).
- **Schichtende:** Bonus von 5 Punkten je Punkt Compliance und Produktivität. Der Endscreen zeigt die Schlagzeile im „Wirtschafts-Kurier“, Rang, Kennzahlen und die Entscheidungen zum Nachlesen.
- Bei einer falschen, zu vorsichtigen oder verpassten Entscheidung erklärt ein Sheet die bessere Antwort; die Uhr steht so lange.

Alle Werte stehen in [`src/game/config.ts`](src/game/config.ts).

## Start & Build

```bash
npm install          # einmalig
npm run dev          # Entwicklungsserver
npm run typecheck    # tsc --noEmit (strict)
npm test             # Headless-Tests der Spiel-Logik inkl. Simulation für die Ränge
npm run build        # Produktions-Build → ../../kib-pro (= prototypes/kib-pro)
```

Technik wie bei „Hilfe oder Haftung?“ PRO: Vite + TypeScript (strict), einzige Laufzeit-Abhängigkeit `gsap`, Sound per WebAudio-Synthese,
Build als klassisches Skript (läuft auch per Doppelklick von der Festplatte).

## URL-Parameter (zum Testen)

| Parameter | Wirkung |
|---|---|
| `?seed=7` | feste Reihenfolge der Anfragen |
| `?time=30` | Schichtdauer in Sekunden |
| `?end=1` | Endscreen mit Demodaten |
| `?fast=1` | kürzere Wartezeiten |
| `?kiosk=1` | Messe-Betrieb: keine Links aus dem Spiel heraus |

## Inhalte

[`src/data/requests.json`](src/data/requests.json): 33 Anfragen von 14 Personen (10 Freigeben, 14 Mit Auflage, 9 Verbieten).
17 stammen aus dem ersten Prototyp; 16 sind aus bereits vorhandenen Karten von „Hilfe oder Haftung?“ abgeleitet (gleiche Aussagen, als Anfrage formuliert).
Felder: `who` (Person), `best` (F/A/V), `msg`, `au` (Auflage, nur bei A), `e` (Erklärung). Fehlerhafte Einträge werden beim Laden verworfen.

## Grafiken

Avatare, Startbild und Zeitungsbilder sind mit Gemini Nano Banana 3 erzeugt (Stilreferenz: Character Sheet der Guide-Figur „Expertin“).
Rohbilder und Prompts liegen in [`art/src/`](art/src/); `python art/build-art.py` schneidet daraus die Dateien in `public/img/`.
Die Guide-Figur und ihre Jubel-Animation sind aus „Hilfe oder Haftung?“ PRO übernommen.

## Ordnerstruktur

```
src/data/     requests.json, Typen, Validierung
src/game/     config (Regeln), deck (Reihenfolge), shift (Logik einer Schicht), params, storage, rng
src/fx/       Partikel, Banner, Shake, Ton (aus „Hilfe oder Haftung?“ PRO übernommen)
src/ui/       game (Steuerung + Effekte), endScreen, mascot, drag, icons
public/       tokens.css, styles.css, Schrift, Bilder
tests/        logic.test.mjs
art/          build-art.py, Rohbilder und Prompts
```

## Offen

- Fachliche Prüfung aller Anfragen und Erklärungen (Compliance/Legal).
- Balancing und Ränge beruhen auf einer Simulation mit angenommenen Spielertypen; nach echten Runden nachjustieren.
- Test auf echten Touch-Geräten.

## Anpassung an Bildschirmgröße und Seitenverhältnis

`src/fx/fit.ts` wählt je nach Seitenverhältnis eine Hochformat- (400 × 640) oder Querformat-Grundfläche (760 × 420) und skaliert die ganze Oberfläche (`.fit`, `transform: scale`) so, dass sie den Bildschirm ohne Scrollen füllt. CSS reagiert auf die Klassen `port`/`land`, `h-700`/`h-800` (niedriges Hochformat) und `short` (niedriges Querformat) am `<html>` statt auf Media Queries; Längen in `vh`/`vw` stehen als `calc(var(--vh) * n)`. Start und Spiel passen immer auf einen Blick, nur die Auswertung scrollt.
