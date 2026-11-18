# Daten und Schnittstellen

Die App verwaltet eine Klasse, einen Raum und eine Sitzzuordnung.
`data/example-project.js` exportiert den gemeinsamen Anfangszustand als `state`.

## Daten

- `className`: Name der Klasse.
- `students`: Schüler mit eindeutiger `id` und `name`.
- `room`: Raum mit `name`, `widthCm`, `heightCm` und `tables`.
- Tisch: `id`, `x`, `y`, `width`, `height`, `rotation` und `seats`.
- Sitzplatz: eindeutige `id` sowie `x`, `y` relativ zum Tisch.
- `assignments`: Zuordnung von Sitzplatz-ID zu Schüler-ID,
  beispielsweise `{ "seat-1": "student-1" }`.

Positionen und Maße sind in Zentimetern angegeben, Drehungen in Grad.
Ein Sitzplatz ist ein Stuhl, nicht ein Tisch.

## Module

`app.js` importiert `state`, verbindet die Buttons mit den Modulen und zeichnet
nach Änderungen die Ansicht über `render()` neu. Die Daten werden direkt verändert;
ein Neuladen der Seite stellt den Anfangszustand wieder her.

- `students.js`: `renderStudents(listElement, students)` zeigt die Liste;
  `addStudent(state, name)` ergänzt einen Namen mit eindeutiger ID.
- `excel-import.js`: `parseXlsx(arrayBuffer)` liest aus `sheet1.xml` einer
  XLSX-Datei Personen als `{ vorname, name }`. Der Parser stammt aus dem
  bereitgestellten Snippet und benötigt keine externe Bibliothek.
- `rooms.js`: `getSeats(room)` liefert die vorhandenen Sitzplatzobjekte als flache Liste;
  `addTable(room, tableData)` soll den Raum verändern.
- `editor.js`: `renderRoom(svg, room, students, assignments)` zeichnet die Ansicht.
- `seating.js`: `generateSeating(students, seats)` liefert eine neue Zuordnung.
  Die Funktion verändert weder Eingabedaten noch Oberfläche.

## Schülerliste aus Excel ergänzen

In der Seitenleiste eine `.xlsx`-Datei auswählen. Die erste Zeile enthält
`Vorname` und `Name` oder `Nachname`; die Reihenfolge der Spalten ist egal.
Leere Namenszeilen werden übersprungen. Wie im Snippet reicht auch eine der
Namensspalten aus. `app.js` verbindet Vor- und Nachname, ergänzt die vorhandene
Liste über `addStudent()` und zeichnet die Ansicht neu. Gleiche Namen werden
als getrennte Schüler übernommen. Die Datei wird lokal im Browser verarbeitet.
Der Import unterstützt keine alten `.xls`-Dateien und liest nur `sheet1.xml`.
Wie bei manuellen Änderungen geht die Liste beim Neuladen der Seite verloren.

## Regeln für die Zusammenarbeit

1. IDs bleiben eindeutig; Schüler über ihre ID identifizieren.
2. Jeder Schüler darf höchstens einmal zugeordnet werden.
3. Ein Sitzplatz hat höchstens einen Schüler.
4. Bei Platzmangel einen verständlichen Fehler melden.
5. Namen mit `textContent` anzeigen.
6. Geometrie im Datenmodell ändern; SVG ist nur die Ansicht.

Neue Datenfelder und Schnittstellen vor einer Erweiterung gemeinsam absprechen.
Der Druckbutton verwendet `window.print()` und `css/print.css`.
