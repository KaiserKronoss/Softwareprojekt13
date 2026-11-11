# Aufgaben und Akzeptanzkriterien

Zuerst A1, B1 und C1 zu einem sichtbaren Ablauf verbinden, danach A2 und B2 ergänzen.
Die Teams stimmen Größe, Reihenfolge und Verantwortlichkeit selbst ab.

## Erste Aufgaben

### A1 – Schüler hinzufügen

**Ausgangspunkt:** Formular in `index.html`, Platzhalter `addStudent()` in `students.js`.
**Aufgabe:** Eingabe trimmen, leere Namen ablehnen, eindeutige ID erzeugen und Schüler hinzufügen.
**Fertig wenn:** Der neue Name erscheint sofort; beim Neuzeichnen keine Dopplung.

### A2 – Schüler entfernen

**Ausgangspunkt:** Noch keine Löschfunktion oder Bedienung vorhanden.
**Aufgabe:** Löschfunktion in `students.js` und Lösch-Button ergänzen; Sitzzuordnungen des gelöschten Schülers entfernen.
**Fertig wenn:** Schüler und alte Platzzuordnung verschwinden.

### B1 – Tisch hinzufügen

**Ausgangspunkt:** Platzhalter `addTable()` in `rooms.js`; Stühle besitzen IDs.
**Aufgabe:** Neuen Doppeltisch mit zwei Plätzen anlegen und eine Bedienung dafür ergänzen.
**Fertig wenn:** Neuer Tisch und beide Stühle erscheinen nach `renderRoom()`; IDs bleiben eindeutig.

### B2 – Tisch verschieben

**Ausgangspunkt:** Noch keine Verschiebefunktion oder Bedienung vorhanden.
**Aufgabe:** Funktion in `rooms.js` ergänzen; zuerst Position über Eingabefelder ändern, später mit Pointer-Events ziehen.
**Fertig wenn:** Die Position bleibt nach Neuzeichnen erhalten.

### C1 – Zufallsverteilung

**Ausgangspunkt:** Platzhalter `generateSeating(students, seats)` in `seating.js`.
**Aufgabe:** Schüler zufällig zuweisen (Fisher-Yates); bei Platzmangel Fehler melden. Eingabedaten unverändert lassen und eine neue Zuordnung zurückgeben.
**Fertig wenn:** Jeder Schüler erhält genau einen vorhandenen Platz, ohne Duplikate. Erneutes Verteilen ermöglicht andere gültige Zuordnungen.

## Spätere Erweiterungen

Module, Datenfelder und Bedienung dafür werden erst bei der Umsetzung gemeinsam festgelegt.

| Ticket | Aufgabe | Fertig wenn |
| --- | --- | --- |
| A3 | Lokal im Browser speichern und laden; ohne gespeicherte Daten das Beispiel laden. | Änderungen nach Neuladen erhalten bleiben. |
| A4 | JSON exportieren/importieren; Struktur vor dem Übernehmen prüfen. | Export und Import denselben Zustand ergeben; ungültige Daten verständliche Fehler zeigen. |
| A5 | CSV-Namensliste importieren und Druckansicht verbessern. | Fiktive Namen eingelesen werden und der Plan auf A4 quer druckbar ist. |
| B3 | Raumvorlagen für Reihen und Gruppen ergänzen. | Zwischen beiden Vorlagen gewechselt werden kann. |
| B4 | Tische in 90°-Schritten drehen und Maße ändern. | Stühle mitdrehen und Tische bedienbar bleiben. |
| C2 | Plätze tauschen und Zuordnungen fixieren. | Keine Duplikate entstehen und fixierte Schüler bei Neuverteilung sitzen bleiben. |
| C3 | Gewünschte und verbotene Nachbarschaft prüfen; zwei Stühle am selben Doppeltisch gelten als benachbart. | Verletzte Paarregeln verständliche Konfliktmeldungen erzeugen. |
| C4 | Begrenzte Suche für regelkonforme Verteilungen ergänzen. | Gefundene Lösungen die Regeln erfüllen; Suchgrenze und nachgewiesene Unlösbarkeit unterschieden werden. |

## Gemeinsame Demo

Schüler hinzufügen → Tisch hinzufügen → verteilen → Namen auf Stühlen sehen → drucken.
Später zusätzlich: speichern und neu laden; widersprüchliche Paarregeln verständlich melden.

## Vorlage für ein Issue

```text
Titel:
Ziel:
Dateien:
Aufgabe:
Fertig wenn:
Abhängigkeiten:
Test / Demo:
```
