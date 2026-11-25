// Team B: Raumdaten. Stühle sind eigenständige Sitzplätze mit IDs.
export function getSeats(room) {
  return room.tables.flatMap(table => (
    table.seats.map(seat => ({ ...seat, tableId: table.id }))
  ));
}

export function addTable(room, tableData) {
  // TODO B1: Tisch erzeugen; eindeutige IDs und gültige Maße sicherstellen.
  throw new Error("Noch offen: Tisch hinzufügen (Ticket B1).");
}
