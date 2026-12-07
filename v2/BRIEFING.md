# Briefing: Lecturio Messe-Games – Runde 2 (Story / Wow / Aha)

## Kontext
Lecturio (E-Learning, Leipzig) zeigt auf einer B2B-Messe seine **KI-Unterweisung im Compliance-Kurs**
(„KI-Anwendungen im Unternehmen – Unterweisung“, 40 Min., 6 Kapitel: Warum der EU AI Act wichtig ist ·
Sicheres Prompten · Risikoklassen & verbotene Praktiken · Chancen & Risiken · Ethik & Recht ·
Handlungsempfehlungen & Richtlinien; plus Führungskräfte-Version „KI-Verordnung“). Art. 4 KI-Verordnung
verpflichtet Unternehmen, KI-Kompetenz ihrer Mitarbeitenden sicherzustellen; Lecturio liefert Schulung + Nachweis.

Zielgruppe am Stand: HR, Compliance-Verantwortliche, Geschäftsführung (B2B). Das Game soll **nicht** primär
Wissen abfragen, sondern einen **Wow-Effekt** und einen **Aha-Moment** erzeugen, der in Erinnerung bleibt.
Story > Highscore. Ton: witzig, überraschend, hochwertig – keine trockene Quiz-Optik.

## Technische Vorgaben (verbindlich)
- **Eine einzige Datei** `index.html` im eigenen Unterordner von `prototypes/v2/`. CSS und JS inline.
- **Komplett offline**: keine CDNs, keine externen Fonts/Bilder/Libraries. Grafik mit SVG, CSS, Canvas und Emoji.
- Optional: `<link rel="stylesheet" href="../../shared/style.css">` für Basis-Tokens (Farben/Buttons). Nicht zwingend.
- **Mobile-first**, spielbar auf Smartphone hoch (375×812) **und** Tablet. Touch + Maus (Pointer Events).
  Kein Hover-only. Große Touch-Ziele (≥ 44 px). `viewport-fit=cover`, `100dvh`.
- **Sound** gern per WebAudio-Synth (kurze Effekte, keine Dateien), mit Mute-Button; Sound erst nach erster Nutzer-Interaktion starten.
- Spieldauer des Prototyps: **3–7 Minuten** mit vollständigem Story-Bogen: Intro → Gameplay → **Twist/Aha** → Ende.
- Endscreen: Auflösung/Reflexion + dezenter Lecturio-Bezug (Unterweisung „KI-Anwendungen im Unternehmen“,
  Nachweis nach Art. 4 KI-Verordnung) + Buttons „Nochmal“ und „Alle Spiele“ (Link `../index.html`).
- Kleiner Link „Alle Spiele“ (→ `../index.html`) auch auf dem Startscreen.
- Für Messe-Betrieb: Spiel muss sich nach Ende oder nach 90 s Inaktivität auf dem Endscreen sauber neu starten lassen (kein Reload nötig).
- Sprache: **Deutsch**, Du-Ansprache, gendergerecht mit Doppelpunkt (Kolleg:innen).
- Fiktive Firma: **Musterfirma GmbH**. Keine echten Markennamen/Personen (auch keine echten KI-Produktnamen).
- Keine Tracking-/Netzwerk-Aufrufe. Persistenz nur, wo das Konzept es verlangt (localStorage).
- Kommentar im Code oben: „Prototyp – Inhalte sind Entwürfe und müssen fachlich (Compliance/Legal) geprüft werden.“

## Corporate Design (aus der Compliance-Flat-Broschüre)
- Grün `#5aaa32` (dunkel `#47891f`, hell `#e7f4df`), Gelb `#fdd98a`, Orange `#f5a623`, Creme `#fff3da`,
  Text `#2b2b2b`, Rot für Gefahr `#e0574f`.
- Formensprache: Rauten (gelb) und Dreiecke (grün) als Deko, abgerundete Karten, viel Weißraum, Sans-Serif
  (`"Open Sans","Noto Sans",system-ui,sans-serif`), fette Headlines.
- Wortmarke: Text „lecturio“, wobei das „o“ ein grüner Kreis mit Play-Dreieck ist (siehe `.brand` in `../../shared/style.css`).
- Die eigentliche Spielwelt darf eigenständig/verspielt aussehen, Rahmen/Menüs aber im Lecturio-Look.

## Qualität
- Lieber **ein kurzer, polierter Abschnitt** mit vollständigem Twist als viel halbfertiger Inhalt.
- Juice: Animationen, Screen-Shake, Partikel, Übergänge, Sound – das ist der Wow-Faktor.
- Nach dem Schreiben JS-Syntax prüfen: Script-Inhalt extrahieren und `node --check` laufen lassen
  (Node 24 ist installiert). Logikfehler durch sorgfältiges Durchdenken der Zustände vermeiden.
- **Nicht** den Browser/Preview benutzen (wird parallel von anderen genutzt) und **keine** Dateien außerhalb des eigenen Ordners ändern.
