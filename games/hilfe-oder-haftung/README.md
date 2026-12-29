# Hilfe oder Haftung? – Messe-Spiel (Phase 1)

Swipe-Quiz von Lecturio zur Unterweisung **„KI-Anwendungen im Unternehmen“** (Art. 4 KI-Verordnung – KI-Kompetenzpflicht).
Läuft am Messestand auf Handys/Tablets per QR-Link (GitHub Pages), komplett offline, ohne Tracking.

> **Prototyp – Inhalte sind Entwürfe und müssen fachlich (Compliance/Legal) geprüft werden.**

## Start & Build

```bash
npm install          # einmalig
npm run dev          # Entwicklungsserver (http://localhost:5173, auch im LAN erreichbar)
npm run typecheck    # tsc --noEmit (strict)
npm test             # Headless-Tests der Spiel-Logik (Node ≥ 22.18, lädt .ts direkt)
npm run build        # Produktions-Build → ../../hoh-pro (= prototypes/hoh-pro)
```

Technik: Vite + TypeScript (strict), einzige Laufzeit-Abhängigkeit `gsap`. Kein Framework.
Karten sind DOM-Elemente, Partikel laufen auf einem Canvas-Overlay, Sound ist reine WebAudio-Synthese (keine Dateien).

## Deploy

`npm run build` schreibt nach `prototypes/hoh-pro/` (Ordner wird vorher geleert):

```
prototypes/hoh-pro/index.html
prototypes/hoh-pro/tokens.css
prototypes/hoh-pro/styles.css
prototypes/hoh-pro/fonts/  img/
prototypes/hoh-pro/assets/index-<hash>.js
```

Den Ordner einfach mit dem Repo nach GitHub Pages pushen. Alle Pfade sind relativ (`base: './'`), das JS ist ein
klassisches `defer`-Skript (IIFE) – das Spiel läuft daher auch per Doppelklick von der Festplatte (`file://`).
Gesamtgröße ≈ 350 KB inkl. Grafiken und Schrift (JS ≈ 65 KB gzip). Keine CDNs, Noto Sans liegt lokal in `fonts/`, `noindex, nofollow`.

Das Stylesheet liegt bewusst in `public/styles.css` (nicht in `src/`), damit der IIFE-Build CSS als separate Datei ausliefert.

## Ordnerstruktur

```
src/
  main.ts              Boot, Screens, Modus, Tastatur, Idle-Reset, Demo-Endscreen
  data/cards.json      Karteninhalte (von Compliance redigierbar)
  data/types.ts        Schema/Typen, Kapitel, Labels
  data/validate.ts     Validierung beim Laden (Dev-Warnungen in der Konsole)
  game/config.ts       Balancing: Zeiten, Punkte, Flow, Combo
  game/session.ts      Rundenlogik (headless): Zeit, Scoring, Flow, Konsequenzen, Sudden Death, Joker
  game/deck.ts         Deck-Builder (Schwierigkeit steigt, Typen verteilt, Paare)
  game/scoring.ts      Punkte/Zeit-Formeln
  game/rng.ts          deterministischer Zufall (Seed)
  game/params.ts       URL-Test-Parameter
  game/storage.ts      localStorage: Bestenliste, Bestwert, Ton
  fx/                  Partikel (Pooling), Shake, Haptik, Audio-Synth, reduced-motion
  ui/game.ts           Rundensteuerung (Zustandsmaschine), Effekte, Konsequenz-Akte, Joker
  ui/drag.ts           Feder-Physik fürs Kartenziehen (Nachlauf, Overshoot, Flick, Greifpunkt-Rotation)
  ui/cardView.ts       Karten-DOM inkl. Illustrations-Slot
  ui/hud.ts            HUD
  ui/endScreen.ts      Endscreen
  ui/tutorial.ts       Übungskarten auf dem Startscreen (zwei Karten zum Wischen)
public/tokens.css      Design-Tokens (Farben, Schrift, Radien, Schatten)
public/styles.css      Lecturio-CD
tests/logic.test.mjs   Tests (Deck, Scoring, Zeit, Flow, Konsequenzen, Sudden Death, Joker, Parameter)
```

## Spielregeln (Kurzfassung)

| Regel | Wert (`src/game/config.ts`) |
|---|---|
| Startzeit Klassik | 60 s |
| richtig / Risikokarte / Goldkarte | +1 s / +1,5 s / +3 s |
| falsch | −2 s |
| Aufwärmphase | die ersten 5 Karten sind leichte Standardkarten; Risiko- und Trickkarten erst ab Karte 10 |
| Neuer Kartentyp | Uhr steht, solange der Tooltip ihn erklärt |
| Modus | erste Runde immer Klassik; Sudden Death bietet der Endscreen an |
| Konsequenz-Karte / Joker | −5 s (Sudden Death: −300 / −150 Punkte) |
| max. Rundendauer | 150 s (auch im Sudden Death → „Feierabend!“) |
| Combo | ×1 … ×4 (+1 je 3 richtige in Folge) |
| Compliance-Flow | ab 5 richtigen in Folge: Punkte ×2, schnellere Karten/Musik |
| Punkte | Standard 100, Risiko 150, Eil 150, Chef:in 250, Trick 200, Gold 100 ×3; +25 je Schwierigkeitsstufe |
| Sudden Death | keine Uhr, 3 Abmahnungen = Ende |
| Eilkarte | 3 s (beim ersten Auftauchen +1,5 s für den Tooltip); abgelaufen = falsch |
| Fehler-Erklärung | Uhr steht, solange die Erklärung sichtbar ist (max. 3,6 s, Antippen = weiter) |
| Serien-Punkte | fünf Punkte unter der Combo zeigen den Weg zum Flow |
| Bestwert | steht als Ziel unter den Punkten; wird er in der Runde geknackt, gibt es eine Feier |
| Ränge | Endscreen: Rang + Abstand zum nächsten Rang (`RANKS` in `config.ts`) |
| Konsequenz | wird eine Karte mit `consequenceText` als „Hilfe“ durchgewunken, kommt 4–8 Karten später die Akte |

Steuerung: Wischen / Buttons. Tastatur: `←` Haftung, `→` Hilfe, `↑ ↓ ← →` bei Risikokarten,
`Enter`/`Leertaste` = weiter (Erklärung, Akte, Start, Nochmal), `L` = Trickkarte aufdecken, `J` = Joker.

## Karten-Schema (`src/data/cards.json`)

```jsonc
{
  "id": "k2-kundenliste",          // eindeutig, sprechend
  "type": "standard",              // standard | risk | rush | boss | trick | gold
  "chapter": "k2",                 // k1…k6 (Kapitel der Unterweisung)
  "difficulty": 1,                 // 1 leicht … 3 schwer
  "image": "img/daten.svg",        // Themen-Illustration (wird von art/map-images.mjs gesetzt)
  "text": "Du kopierst …",         // Kartentext, empfohlen ≤ 160 Zeichen
  "answer": "haftung",             // hilfe | haftung   (risk: verboten | hoch | transparenz | minimal)
  "explain": "Personenbezogene …", // Erklärung, empfohlen ≤ 140 Zeichen
  "hint": "Namen und …",           // optional: Joker-Hinweis (sonst source bzw. explain)
  "source": "Art. 5, 6, 28 DSGVO", // optional: Fundstelle für Compliance
  "detail": "…enthält Gesundheitsdaten", // nur trick: verstecktes Detail (Gedrückthalten)
  "pressure": "Bis 12 Uhr!",       // nur boss: Druck-Zettel
  "timeLimit": 3,                  // nur rush: optionales Zeitlimit in s (1,5–10)
  "badge": "🔁 Gleiches Tool, anderer Zweck", // optional: Label auf der Karte
  "pair": "zweck",                 // optional: Karten mit gleicher pair-ID kommen direkt nacheinander (Dateireihenfolge)
  "consequenceTitle": "Meldung an die Datenschutzbehörde", // optional
  "consequenceText": "Erinnerst du dich an …"              // optional → Konsequenz-Karte
}
```

Zur Laufzeit entsteht aus `consequenceText` eine Konsequenz-Karte (`type: "consequence"`, `consequenceOf: <id>`).
Beim Laden prüft `validate.ts` jede Karte: Fehler (ungültiger Typ, falsche Antwort, fehlendes Detail …) verwerfen die Karte,
Hinweise (zu lange Texte …) erscheinen im Dev-Modus in der Browser-Konsole. `npm test` prüft die Datei ebenfalls.

Aktueller Pool: **71 Karten** – standard 31, risk 17, rush 6, boss 6, trick 6, gold 5;
Kapitel k1 9 · k2 13 · k3 18 · k4 10 · k5 10 · k6 11; 10 Karten mit Konsequenz.

## Test-Parameter (URL)

| Parameter | Wirkung |
|---|---|
| `?seed=123` | deterministisches Deck (gleiche Antworten → gleicher Verlauf) |
| `?mode=sudden` | Sudden Death vorauswählen (`classic` = Klassik) |
| `?type=boss` | erzwingt den Typ als erste Karte und macht ihn danach ~5× häufiger: `boss`, `rush`, `trick`, `gold`, `risk`, `standard` |
| `?type=consequence` | plant direkt nach der ersten Karte eine Konsequenz-Akte ein; weitere Konsequenzen kommen nach 1–2 statt 4–8 Karten |
| `?time=999` | Startzeit in Sekunden (hebt auch die 150-s-Grenze entsprechend an) |
| `?end=1` | Endscreen sofort mit Demodaten (Einträge werden nicht gespeichert) |
| `?fast=1` | ohne Countdown/Tooltips, kürzere Wartezeiten und Erklärungen |
| `?kiosk=1` | Messe-Betrieb: blendet den Link „Alle Spiele“ aus |

Kombinierbar, z. B. `index.html?seed=7&type=trick&fast=1`.

## Messe-Betrieb

- Nach 90 s ohne Interaktion springt der Endscreen zurück zum Start (nie während einer Runde – dort läuft der Timer immer weiter, die Runde endet von selbst, spätestens nach 150 s).
- Startscreen zeigt zwei Übungskarten zum Wischen; unberührt wackelt die Karte als Blickfang hin und her.
- `prefers-reduced-motion`: kein Shake, keine Zeitlupe, kaum Partikel, keine Hintergrund-Animation.
- Bestenliste/Bestwert getrennt je Modus, nur im `localStorage` des Geräts (Spitzname max. 12 Zeichen).
- Sound startet erst nach der ersten Interaktion; Ton-Taste oben rechts (Zustand wird gespeichert).

## Phase 2: Grafik & Sound

**Illustrationen (flache Vektorgrafik im Lecturio-Stil, SVG, zusammen ~25 KB)**
- Quelle: `art/build-illustrations.mjs` – zeichnet die 13 Themen-Motive aus gemeinsamen Bausteinen (Raum, Monitor, Figur, KI-Chip).
- Export: `node art/build-illustrations.mjs` schreibt `public/img/<motiv>.svg` (320×200, Wichtiges liegt mittig, die Karte beschneidet seitlich).
- Motive: daten, chatbot, recruiting, deepfake, kamera, schulung, dokument, laptop, fakten, urheber, richtlinie, chef, ki.
- Zuordnung Karte → Motiv: `node art/map-images.mjs` schreibt `"image"` in `cards.json`
  (Liste im Skript pflegen; neue Karten ohne Eintrag bekommen ein Motiv je Kapitel).
- Guide-Figur „Expertin“: mit Gemini Nano Banana 3 erzeugt (Rohbilder, Character Sheet und Prompts in `art/guide-src/`). `python art/build-guide.py` schneidet daraus `public/img/guide-<pose>.webp` (fünf Posen) und die Jubel-Animation `guide-jubel.webp` (sechs Frames), zusammen ~150 KB. Braucht Pillow und numpy.
- Farben, Schrift (Noto Sans, `public/fonts/`), Radien und Schatten stehen in `public/tokens.css`; Vorschau der Gestaltung in `design/`.
- **Gestaltungsregel: keine Emojis.** Symbole nur als Linien-Icons aus `src/ui/icons.ts` (im HTML: `<i data-icon="clock"></i>`).

**Guide-Figur** (`src/ui/mascot.ts`) – Posen: neutral, happy, shock, explain, cool
- Startscreen (wippt leicht), Tooltips neuer Kartentypen & Joker (explain), Combo alle 3 / Goldkarte (happy),
  Fehler & Haftungsfall (shock), Compliance-Flow (cool, bleibt sichtbar), Endscreen je nach Ergebnis.

**Sound** (`src/fx/audio.ts` + `src/fx/audio/*`): reine WebAudio-Synthese mit Kompressor/Limiter, Hall und Ducking;
adaptive Musik (Combo-/Flow-/Spannungs-Schichten, 7 Akkordfolgen, Tonart je Runde); geschichtete SFX mit Zufallsvariation.

## Anpassung an Bildschirmgröße und Seitenverhältnis

`src/fx/fit.ts` wählt je nach Seitenverhältnis eine Hochformat- (400 × 640) oder Querformat-Grundfläche (760 × 420) und skaliert die ganze Oberfläche (`.fit`, `transform: scale`) so, dass sie den Bildschirm ohne Scrollen füllt. CSS reagiert auf die Klassen `port`/`land`, `h-700`/`h-800` (niedriges Hochformat) und `short` (niedriges Querformat) am `<html>` statt auf Media Queries; Längen in `vh`/`vw` stehen als `calc(var(--vh) * n)`. Start und Spiel passen immer auf einen Blick, nur die Auswertung scrollt.
