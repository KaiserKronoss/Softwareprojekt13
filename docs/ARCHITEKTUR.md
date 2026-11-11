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
  `addStudent(state, name)` soll den Zustand verändern.
- `rooms.js`: `getSeats(room)` liefert die vorhandenen Sitzplatzobjekte als flache Liste;
  `addTable(room, tableData)` soll den Raum verändern.
- `editor.js`: `renderRoom(svg, room, students, assignments)` zeichnet die Ansicht.
- `seating.js`: `generateSeating(students, seats)` liefert eine neue Zuordnung.
  Die Funktion verändert weder Eingabedaten noch Oberfläche.

## Regeln für die Zusammenarbeit

1. IDs bleiben eindeutig; Schüler über ihre ID identifizieren.
2. Jeder Schüler darf höchstens einmal zugeordnet werden.
3. Ein Sitzplatz hat höchstens einen Schüler.
4. Bei Platzmangel einen verständlichen Fehler melden.
5. Namen mit `textContent` anzeigen.
6. Geometrie im Datenmodell ändern; SVG ist nur die Ansicht.

Neue Datenfelder und Schnittstellen vor einer Erweiterung gemeinsam absprechen.
Der Druckbutton verwendet `window.print()` und `css/print.css`.
