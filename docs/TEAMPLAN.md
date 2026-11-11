# Sechs Entwickler in drei Zweierteams

Die Aufteilung ist ein Startvorschlag. Die Teams organisieren ihre Arbeit selbst.
Für jede Änderung prüft möglichst eine Person aus einem anderen Team den Code.

| Team | Entwickler | Einstieg | Dateien |
| --- | --- | --- | --- |
| A – Schüler | 1 und 2 | Schüler hinzufügen und entfernen, Formulare | `students.js`, Teile `app.js`, `index.html` |
| B – Raum & Grafik | 3 und 4 | Tisch hinzufügen, Position ändern und anzeigen | `rooms.js`, `editor.js`, `editor.css` |
| C – Verteilung | 5 und 6 | Zufallsverteilung, Platzmangel und Duplikate prüfen | `seating.js`, Anbindung in `app.js` |

## Zusammenarbeit und Reihenfolge

1. Datenformat und Funktionsschnittstellen gemeinsam verstehen.
2. A1, B1 und C1 parallel bearbeiten und früh zusammenführen:
   Schüler hinzufügen, Tisch hinzufügen, verteilen und Ergebnis anzeigen.
3. A2 und B2 ergänzen; das Zusammenspiel und den Browserdruck prüfen.
4. Erst danach Erweiterungen aus `TICKETS.md` auswählen.

Pro Ticket: klarer Akzeptanztest, kleiner Branch und gegenseitige Review.
Änderungen in `app.js`, `index.html` und am Datenformat vorher abstimmen.
Speicher-, Export- und Regelmodule werden erst bei der jeweiligen Erweiterung angelegt.

Der Scrum Master moderiert Planung und Hindernisse. Die Schüler schneiden und
übernehmen ihre Aufgaben selbst.
