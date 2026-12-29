# KI-Beauftragte:r für 90 Sekunden – Desktop-Variante

Entscheidungsspiel von Lecturio zur Unterweisung **„KI-Anwendungen im Unternehmen“** und zur Führungskräfte-Version **„KI-Verordnung“**.
Zweite Spielmechanik zu denselben Inhalten wie [`../ki-beauftragte`](../ki-beauftragte/) (Wisch-Version, bleibt als Vorlage bestehen):
Hier ist der Bildschirm ein **virtueller Arbeitsplatz** mit Programmen, in denen die Anfragen der Kolleg:innen eingehen.

> **Prototyp – Inhalte sind Entwürfe und müssen fachlich (Compliance/Legal) geprüft werden.**

## Spielprinzip

Du bist für eine Schicht von 90 Sekunden (im Spiel: 9 bis 17 Uhr) KI-Beauftragte:r der Musterfirma GmbH.

1. **Programm öffnen:** Anfragen gehen im **Chat** und im **E-Mail-Programm** ein. Symbole auf dem Desktop und im Dock zeigen, wie viele Nachrichten warten.
2. **Nachricht wählen und lesen:** Jedes Programm zeigt eine Liste; ein Balken unter jeder Zeile zeigt die verbleibende Geduld.
3. **Entscheiden:** Verbieten, Mit Auflage oder Freigeben.

- **Mehrere Anfragen gleichzeitig:** Bis zu vier Anfragen sind parallel offen. Die Geduld läuft ab Eingang – auch ungelesen. Wer zuerst drankommt, entscheidest du.
- **Zu lange gewartet:** Die Person macht es einfach selbst. Das zählt wie eine Freigabe ohne Punkte; das Spiel läuft dabei weiter.
- **Anrufe:** Eilanfragen klingeln als Anruf über allem (kurze Geduld, +50 Punkte).
- **Chefsachen:** E-Mails der Geschäftsführung sind als „Wichtig“ markiert (Punkte ×2, Wirkung auf die Anzeigen ×1,5).
- **Zwei Anzeigen:** Compliance und Produktivität (Start 60). Fällt eine auf 0, endet die Schicht sofort. Stehen beide bei mindestens 70, zählen Punkte doppelt (Balance).
- **Punkte:** 100 je optimaler Entscheidung plus bis zu 50 für Tempo, mal Serien-Multiplikator (×1 bis ×4).
- **Termine:** nach 30 s der Quartalsbericht (Produktivität ≥ 50 → +200), nach 60 s die Stichprobe der Aufsicht (Compliance ≥ 50 → +300).
- Bei einer falschen oder zu vorsichtigen Entscheidung erklärt ein Sheet die bessere Antwort; die Uhr steht so lange.
- Auf breiten Bildschirmen (ab ca. 760 px) lassen sich Chat und E-Mail nebeneinander öffnen, auf dem Handy ist ein Fenster zur Zeit offen.

Tastatur: `C` Chat, `M` E-Mail, `1` Verbieten, `2` Mit Auflage, `3` Freigeben, `Esc` zurück.
Alle Werte stehen in [`src/game/config.ts`](src/game/config.ts).

## Start & Build

```bash
npm install          # einmalig
npm run dev          # Entwicklungsserver
npm run typecheck    # tsc --noEmit (strict)
npm test             # Headless-Tests der Spiel-Logik inkl. Simulation für die Ränge
npm run build        # Produktions-Build → ../../kib-desktop (= prototypes/kib-desktop)
```

URL-Parameter zum Testen: `?seed=7` (feste Reihenfolge), `?time=30` (Schichtdauer), `?end=1` (Endscreen mit Demodaten), `?fast=1`, `?kiosk=1`.

## Aufbau

```
src/data/     requests.json (wie Wisch-Version, zusätzlich Betreff `subj` für E-Mails), Typen, Validierung
src/game/     desk.ts (Logik: paralleler Posteingang), deck.ts, config.ts, params, storage, rng
src/ui/       desktop.ts (Fenster, Chat, E-Mail, Anruf, Effekte), endScreen, mascot, icons
src/fx/       Partikel, Banner, Shake, Ton (aus „Hilfe oder Haftung?“ PRO)
tests/        logic.test.mjs
art/src/      Rohbild und Prompt des Desktop-Hintergrunds (Gemini Nano Banana 3)
```

Avatare, Startbild, Zeitungsbilder und Guide-Figur stammen aus der Wisch-Version bzw. aus „Hilfe oder Haftung?“ PRO.
Die Bestenliste ist von der Wisch-Version getrennt (eigener Speicher-Schlüssel).

## Offen

- Fachliche Prüfung aller Anfragen und Erklärungen (Compliance/Legal).
- Balancing und Ränge beruhen auf einer Simulation mit angenommenen Spielertypen; nach echten Runden nachjustieren.
- Test auf echten Touch-Geräten.

## Telefon und Aufgaben-Board

- **Telefon:** Eilanfragen klingeln (Leiste oben, Zähler am Telefon-Symbol). Angenommen wird über die Leiste, das Symbol oder die Taste `T`.
- **Aufgaben-Board:** drittes Fenster-Programm (Taste `B`) mit drei Spalten.
  - *Neu:* Tickets, die Kolleg:innen direkt einstellen – ein eigener Eingangskanal neben Chat und E-Mail (`ticketShare`).
  - *Zurückgestellt:* Jede Anfrage (auch ein Anruf) lässt sich einmal mit „Später“ als To-do ablegen. Sie bekommt eine neue Frist (`boardTime`), bringt dann aber keinen Tempo-Bonus mehr. Höchstens `boardSlots` To-dos; sie zählen nicht zum Posteingang, es kommt also weiter Neues.
  - *Erledigt:* die letzten entschiedenen Tickets.
- To-dos, die bei Feierabend noch liegen, kosten je `backlogPenalty` Punkte vom Firmenzustand-Bonus und stehen im Endscreen unter „Hier wäre mehr drin gewesen“.

## Anpassung an Bildschirmgröße und Seitenverhältnis

`src/fx/fit.ts` wählt je nach Seitenverhältnis eine Hochformat- (400 × 640) oder Querformat-Grundfläche (760 × 420) und skaliert die ganze Oberfläche (`.fit`, `transform: scale`) so, dass sie den Bildschirm ohne Scrollen füllt. CSS reagiert auf die Klassen `port`/`land`, `h-700`/`h-800` (niedriges Hochformat) und `short` (niedriges Querformat) am `<html>` statt auf Media Queries; Längen in `vh`/`vw` stehen als `calc(var(--vh) * n)`. Start und Spiel passen immer auf einen Blick, nur die Auswertung scrollt.

## Musik

- `public/music/title.mp3` (mit Gesang): Start- und Auswertungsbildschirm. `public/music/game.mp3` (instrumental): während der Runde.
- Beide Dateien enthalten eine eingebackene Schleife; die Schleifenpunkte stehen in `src/fx/audio/tracks.ts` (Titel 26,24 s → 95,44 s, Runde 28,67 s → 114,27 s). Wer eine Datei ersetzt, muss die Punkte dort anpassen.
- Übergänge (`audio.setScene` in `src/fx/audio.ts`): Der Titelsong beginnt mit der ersten Berührung (Browser erlauben vorher keinen Ton), blendet im Countdown aus, das Instrumental startet mit „Los!“ und blendet am Rundenende aus; in der Auswertung setzt der Titelsong am Schleifenanfang weich wieder ein und läuft beim Wechsel zurück zum Start durch.
- Können die Dateien nicht geladen werden (z. B. Start per Doppelklick von der Festplatte), spielt in der Runde die synthetische Musik; Titel und Auswertung bleiben dann ohne Musik.
