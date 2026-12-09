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
prototypes/hoh-pro/styles.css
prototypes/hoh-pro/assets/index-<hash>.js
```

Den Ordner einfach mit dem Repo nach GitHub Pages pushen. Alle Pfade sind relativ (`base: './'`), das JS ist ein
klassisches `defer`-Skript (IIFE) – das Spiel läuft daher auch per Doppelklick von der Festplatte (`file://`).
Gesamtgröße ≈ 195 KB (≈ 65 KB gzip). Keine CDNs, keine externen Fonts, `noindex, nofollow`.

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
  ui/attract.ts        Attract-Animation auf dem Startscreen
public/styles.css      Lecturio-CD
tests/logic.test.mjs   Tests (Deck, Scoring, Zeit, Flow, Konsequenzen, Sudden Death, Joker, Parameter)
```

## Spielregeln (Kurzfassung)

| Regel | Wert (`src/game/config.ts`) |
|---|---|
| Startzeit Klassik | 45 s |
| richtig / Risikokarte / Goldkarte | +1 s / +1,5 s / +3 s |
| falsch | −3 s |
| Konsequenz-Karte / Joker | −5 s (Sudden Death: −300 / −150 Punkte) |
| max. Rundendauer | 150 s (auch im Sudden Death → „Feierabend!“) |
| Combo | ×1 … ×4 (+1 je 3 richtige in Folge) |
| Compliance-Flow | ab 5 richtigen in Folge: Punkte ×2, schnellere Karten/Musik |
| Punkte | Standard 100, Risiko 150, Eil 150, Chef:in 250, Trick 200, Gold 100 ×3; +25 je Schwierigkeitsstufe |
| Sudden Death | keine Uhr, 3 Abmahnungen = Ende |
| Eilkarte | 3 s (beim ersten Auftauchen +1,5 s für den Tooltip); abgelaufen = falsch |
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
  "icon": "📇",                    // Platzhalter-Illustration (Phase 2: Bild)
  "image": "img/k2-kundenliste.webp", // optional, ersetzt das Emoji (Datei in public/ ablegen)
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

Kombinierbar, z. B. `index.html?seed=7&type=trick&fast=1`.

## Messe-Betrieb

- Nach 90 s ohne Interaktion springt der Endscreen zurück zum Start (nie während einer Runde – dort läuft der Timer immer weiter, die Runde endet von selbst, spätestens nach 150 s).
- Startscreen zeigt eine Attract-Animation (Demo-Karten wischen sich selbst).
- `prefers-reduced-motion`: kein Shake, keine Zeitlupe, kaum Partikel, keine Hintergrund-Animation.
- Bestenliste/Bestwert getrennt je Modus, nur im `localStorage` des Geräts (Spitzname max. 12 Zeichen).
- Sound startet erst nach der ersten Interaktion; Ton-Taste oben rechts (Zustand wird gespeichert).

## Phase 2 (Ausblick)

Jede Karte hat einen Illustrations-Slot (`.illu`, getöntes Feld je Kapitel). Für Blender-Renderings Bilder unter
`public/img/` ablegen und per `"image": "img/…"` in der Karte referenzieren – das Emoji entfällt dann automatisch.
