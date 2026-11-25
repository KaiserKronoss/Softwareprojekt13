import { renderRoom } from "./editor.js";

// Team B: Raumdaten. Stühle sind eigenständige Sitzplätze mit IDs.
export function getSeats(room) {
  return room.tables.flatMap(table => table.seats);
}

// TODO B1: Tisch erzeugen; eindeutige IDs und gültige Maße sicherstellen.
//throw new Error("Noch offen: Tisch hinzufügen (Ticket B1).");

export function newTable(state) {
  // Neue Tisch-ID erstellen
  const newTable = {
    id: `table-${Date.now()}`,
    x: 20,
    y: 20,
    width: 125,
    height: 65,
    rotation: 0,
    seats: []
  };

  // Neuen Tisch zum Dictionary hinzufügen
  state.room.tables.push(newTable);

  // Kontrolle in der Konsole
  console.log("Neuer Tisch erstellt:", newTable);
  console.log("Alle Tische:", state.room.tables);

}
