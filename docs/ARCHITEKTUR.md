# Daten und Schnittstellen

Die App verwaltet einen aktuellen Sitzplan und eine Sammlung gespeicherter
Räume und Klassenlisten. Ohne gespeicherten Sitzplan startet sie mit dem leeren Projekt aus
`data/empty-project.js`.

## Daten

- `className` und `students`: Klassenname und Liste aus Schüler-ID und Name.
  Gleiche Namen können vorkommen. Die IDs unterscheiden die Personen.
- `wishPairs` und `vetoPairs`: Jeweils eine Liste von Paaren aus zwei Schüler-IDs.
- `room`: Raumname, Breite, Tiefe und Tische.
- Tisch: `id`, `x`, `y`, `width`, `height`, `rotation` und `seats`.
- Sitzplatz: Eindeutige `id` und Position relativ zum Tisch.
- `assignments`: Zuordnung von Sitzplatz-ID zu Schüler-ID,
  beispielsweise `{ "seat-1": "student-1" }`.
- `fixedSeats`: IDs belegter Plätze, die bei der Zufallsverteilung erhalten bleiben.

Positionen und Maße sind in Zentimetern angegeben, Drehungen in Grad.
Ein Tisch hat einen oder zwei Plätze. Zwei Personen am selben Tisch gelten
als Nachbarn.

## Module

- `app.js` verbindet Formulare und Buttons mit den Fachmodulen. Nach einer
  Änderung zeichnet es die Ansicht neu und speichert den aktuellen Zustand.
- `students.js` verwaltet die Liste. Beim Entfernen einer Person werden auch
  ihr Platz und ihre Paarregeln entfernt.
- `excel-import.js` liest aus dem ersten Tabellenblatt einer `.xlsx`-Datei
  die Spalten `Vorname` und `Name` oder `Nachname`. Eine Namensspalte
  genügt. Die Kopfzeile steht in der ersten Zeile.
- `rooms.js` erstellt Raumvorlagen und Tische, berechnet Stuhlpositionen und
  begrenzt die Tischposition auf den Raum. `getSeats(room)` liefert die
  Plätze als Liste und ergänzt bei jedem Platz die zugehörige Tisch-ID.
  Benedikts `newTable(state, tableData)` fügt den Tisch mit Stühlen und gültiger
  Position zu `state.room.tables` hinzu. Adams `rotateTable()` ändert den Winkel.
  `rotateTableAndFit()` wendet die Drehung auf eine Kopie an und begrenzt die
  neue Position vor dem Übernehmen.
- `editor.js` zeichnet das SVG und verarbeitet Zeiger- und Tastaturereignisse.
  Hannos Ziehlogik speichert den Abstand zwischen Zeiger und Tischposition.
  Beim Ziehen ändert sich zuerst nur die Anzeige. Loslassen übernimmt die Position.
- `seating.js` setzt, tauscht und verteilt Schüler. Tobias' Zufallssuche bewertet
  bei Paarregeln bis zu 1000 Verteilungen, zuerst nach Vetoverstößen, dann nach
  offenen Wünschen. Falls nötig, sucht die Tischsuche nach einer gültigen oder
  besseren Verteilung. Fixierte Plätze bleiben erhalten. Bei Platzmangel,
  unlösbaren Vetos oder Erreichen des Suchlimits ohne gültiges Ergebnis
  meldet die App einen Fehler und behält den bisherigen Plan.
- `storage.js` validiert beim Laden die Daten und verwendet `localStorage`
  für den Sitzplan und die Sammlung. Raum- und Klassenexporte sind JSON-Dateien.
  Ein Klassenexport enthält auch die Wunsch- und Vetopaare. Beim Laden oder
  Importieren eines Raums oder einer Klasse beginnt die Sitzzuordnung leer.
- `css/print.css` formatiert den Plan mit vollständigen Namen für A4 quer.
  Der Druckbutton öffnet den Dialog des Browsers, in dem auch PDF gewählt werden kann.

## Regeln für die Zusammenarbeit

1. Personen und Plätze über ihre IDs identifizieren.
2. Jeder Schüler darf höchstens einmal zugeordnet werden.
3. Ein Sitzplatz hat höchstens einen Schüler.
4. Namen mit `textContent` anzeigen.
5. Geometrie im Datenmodell ändern. Das SVG zeigt den Zustand.
