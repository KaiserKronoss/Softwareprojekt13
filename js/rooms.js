// Team B: Raumdaten. Stühle sind eigenständige Sitzplätze mit IDs.
export function getSeats(room) {
  return room.tables.flatMap(table => table.seats);
}

export function addTable(room, tableData) {
  throw new Error("Noch offen: Tisch hinzufügen (Ticket B1).");
}

// Funktion zum Rotieren der Tische inkl. der Stühle (0-360°)
export function rotateTable(room, tableID, degrees) { 
  const table = room.tables.find(t => t.id === tableID);
  if (!table) {
    throw new Error("Tisch" + tableID + "nicht gefunden.");
  }
  table.rotation = (((table.rotation + degrees) % 360) + 360) % 360;
}