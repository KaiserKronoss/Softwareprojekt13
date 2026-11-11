// Team B: Raumdaten. Stühle sind eigenständige Sitzplätze mit IDs.
export function getSeats(room) {
  return room.tables.flatMap(table => table.seats);
}

export function addTable(room, tableData) {
  // TODO B1: Tisch erzeugen; eindeutige IDs und gültige Maße sicherstellen.
  throw new Error("Noch offen: Tisch hinzufügen (Ticket B1).");
}
