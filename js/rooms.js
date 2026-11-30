// Maße und Positionen sind in Zentimetern angegeben.
export const DEFAULT_TABLE = { width: 125, height: 65, seatCount: 2, rotation: 0 };
export const CHAIR_RADIUS = 23;
export const MIN_WIDTH_PER_SEAT = 2 * CHAIR_RADIUS;
export const DIRECTIONS = { 0: "Zur Tafel", 90: "Nach rechts", 180: "Von der Tafel weg", 270: "Nach links" };

const WALL_GAP = 6;
const TABLE_GAP = 14;
const BOARD_SPACE = 68;

export function getSeats(room) {
  return room.tables.flatMap(table => (
    table.seats.map(seat => ({ ...seat, tableId: table.id }))
  ));
}

export function checkRoomSize(width, height) {
  if (![width, height].every(value => Number.isFinite(value) && value >= 100 && value <= 5000)) {
    throw new Error("Raummaße müssen zwischen 100 und 5000 cm liegen.");
  }
}

export function checkTableSize({ width, height, seatCount, rotation }) {
  if (![1, 2].includes(seatCount) || !Object.hasOwn(DIRECTIONS, rotation)) {
    throw new Error("Bitte eine gültige Platzzahl und Tischrichtung wählen.");
  }
  const minWidth = seatCount * MIN_WIDTH_PER_SEAT;
  if (!Number.isFinite(width) || width < minWidth || !Number.isFinite(height) || height < 30) {
    throw new Error(`Der Tisch braucht mindestens ${minWidth} cm Breite und 30 cm Tiefe.`);
  }
}

// Das Rechteck um Tisch und Stühle mitdrehen. So bleiben beim Ziehen auch die Stühle im Raum.
export function getTableBounds(table) {
  const centerX = table.width / 2;
  const centerY = table.height / 2;
  const angle = table.rotation * Math.PI / 180;
  const cos = Math.round(Math.cos(angle));
  const sin = Math.round(Math.sin(angle));
  const minX = Math.min(0, ...table.seats.map(seat => seat.x - CHAIR_RADIUS));
  const maxX = Math.max(table.width, ...table.seats.map(seat => seat.x + CHAIR_RADIUS));
  const minY = Math.min(0, ...table.seats.map(seat => seat.y - CHAIR_RADIUS));
  const maxY = Math.max(table.height, ...table.seats.map(seat => seat.y + CHAIR_RADIUS));
  const corners = [[minX, minY], [minX, maxY], [maxX, minY], [maxX, maxY]];
  const xs = corners.map(([x, y]) => centerX + (x - centerX) * cos - (y - centerY) * sin);
  const ys = corners.map(([x, y]) => centerY + (x - centerX) * sin + (y - centerY) * cos);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

function positionLimits(room, bounds) {
  const minX = WALL_GAP - bounds.left;
  const maxX = room.widthCm - WALL_GAP - bounds.right;
  const minY = WALL_GAP - bounds.top;
  const maxY = room.heightCm - WALL_GAP - bounds.bottom;
  if (!(minX <= maxX && minY <= maxY)) throw new Error("Der Tisch mit Stühlen passt so nicht in den Raum.");
  return { minX, maxX, minY, maxY };
}

export function fitTablePosition(room, table, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Bitte eine gültige Position eingeben.");
  const { minX, maxX, minY, maxY } = positionLimits(room, getTableBounds(table));
  return { x: Math.max(minX, Math.min(maxX, x)), y: Math.max(minY, Math.min(maxY, y)) };
}

export function resizeRoom(room, name, widthCm, heightCm) {
  checkRoomSize(widthCm, heightCm);
  const newRoom = { name, widthCm, heightCm, tables: [] };
  // Erst alle Positionen prüfen, damit die Größenänderung nur vollständig übernommen wird.
  newRoom.tables = room.tables.map(table => ({
    ...table,
    ...fitTablePosition(newRoom, table, table.x, table.y)
  }));
  return newRoom;
}

function nextId(prefix, ids) {
  let number = 1;
  while (ids.has(`${prefix}-${number}`)) number++;
  const id = `${prefix}-${number}`;
  ids.add(id);
  return id;
}

function makeSeats(room, width, height, seatCount, previousSeats = []) {
  const seatIds = new Set(getSeats(room).map(seat => seat.id));
  const seats = [];
  for (let index = 0; index < seatCount; index++) {
    seats.push({
      id: previousSeats[index]?.id ?? nextId("seat", seatIds),
      x: (index + 0.5) * width / seatCount,
      y: height + CHAIR_RADIUS + 3
    });
  }
  return seats;
}

function findFreePosition(room, table) {
  const bounds = getTableBounds(table);
  const { minX, maxX, minY, maxY } = positionLimits(room, bounds);
  const boardWidth = Math.min(230, room.widthCm * 0.4);
  const boardLeft = (room.widthCm - boardWidth) / 2;
  const occupied = room.tables.map(other => {
    const box = getTableBounds(other);
    return { left: other.x + box.left, right: other.x + box.right,
      top: other.y + box.top, bottom: other.y + box.bottom };
  });

  occupied.push({ left: boardLeft, right: boardLeft + boardWidth, top: 12, bottom: 54 });

  // Mögliche Positionen liegen an einer Wand oder rechts bzw. unterhalb eines Hindernisses.
  const xs = [
    minX, ...occupied.map(box => box.right + TABLE_GAP - bounds.left), maxX
  ];
  const ys = [
    BOARD_SPACE - bounds.top, ...occupied.map(box => box.bottom + TABLE_GAP - bounds.top),
    minY
  ];
  const uniqueXs = new Set(xs);
  for (const y of new Set(ys)) {
    for (const x of uniqueXs) {
      if (x < minX || x > maxX || y < minY || y > maxY) continue;
      const overlaps = occupied.some(box => x + bounds.left < box.right && x + bounds.right > box.left
        && y + bounds.top < box.bottom && y + bounds.bottom > box.top);
      if (!overlaps) return { x, y };
    }
  }
  throw new Error("Für diesen Tisch ist kein freier Platz vorhanden. Maße ändern oder einen Tisch verschieben.");
}

// Wie bei Benedikt wird zuerst das Tischobjekt erstellt und dann in die Tischliste eingefügt.
export function newTable(state, tableData = DEFAULT_TABLE) {
  const room = state.room;
  const { x, y, width, height, seatCount, rotation } = { ...DEFAULT_TABLE, ...tableData };
  checkTableSize({ width, height, seatCount, rotation });
  const newTable = {
    id: nextId("table", new Set(room.tables.map(table => table.id))),
    x,
    y,
    width,
    height,
    rotation,
    seats: makeSeats(room, width, height, seatCount)
  };
  const position = x === undefined
    ? findFreePosition(room, newTable)
    : fitTablePosition(room, newTable, x, y);
  Object.assign(newTable, position);
  state.room.tables.push(newTable);
  return newTable;
}

export function addTable(room, tableData) {
  return newTable({ room }, tableData);
}

export function addTables(room, tableData, count) {
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("Bitte eine gültige Anzahl Tische eingeben.");
  checkTableSize(tableData);
  const tableArea = tableData.width * (tableData.height + 2 * CHAIR_RADIUS + 3);
  const roomArea = (room.widthCm - 2 * WALL_GAP) * (room.heightCm - 2 * WALL_GAP);
  if (count * tableArea > roomArea) throw new Error("Für die gewünschte Anzahl Tische ist der Raum zu klein.");

  const draft = { ...room, tables: [...room.tables] };
  for (let index = 0; index < count; index++) {
    addTable(draft, tableData);
  }
  return draft;
}

// Adams Funktion zum Rotieren der Tische inkl. der Stühle (0-360°)
export function rotateTable(room, tableID, degrees) {
  const table = room.tables.find(t => t.id === tableID);
  if (!table) {
    throw new Error("Tisch" + tableID + "nicht gefunden.");
  }
  table.rotation = (((table.rotation + degrees) % 360) + 360) % 360;
}

export function rotateTableAndFit(room, table, degrees) {
  // Erst eine Kopie drehen und prüfen. Bei einem Fehler behält der Raum seinen bisherigen Tisch.
  const rotatedTable = { ...table };
  rotateTable({ tables: [rotatedTable] }, table.id, degrees);
  if (!Object.hasOwn(DIRECTIONS, rotatedTable.rotation)) {
    throw new Error("Bitte eine Tischrichtung in 90°-Schritten wählen.");
  }
  const position = fitTablePosition(room, rotatedTable, table.x, table.y);
  return { ...rotatedTable, ...position };
}

export function updateTable(room, table, tableData) {
  checkTableSize(tableData);
  const { x, y, width, height, seatCount, rotation } = tableData;
  const updated = {
    id: table.id,
    x,
    y,
    width,
    height,
    rotation: table.rotation,
    seats: makeSeats(room, width, height, seatCount, table.seats)
  };
  // Das Menü gibt die Zielrichtung an, rotateTable erwartet die Änderung in Grad.
  return rotateTableAndFit(room, updated, rotation - table.rotation);
}

export function createLayout(room, layout) {
  const newRoom = { ...room, tables: [] };
  if (layout === "empty") return newRoom;

  // Bei Gruppen stehen zwei Doppeltische einander gegenüber, mit den Stühlen außen.
  const group = layout === "groups";
  const { width, height } = DEFAULT_TABLE;
  const tableCount = 15;
  const blocks = group ? Math.ceil(tableCount / 2) : tableCount;
  const seatDepth = 2 * CHAIR_RADIUS + 3;
  const blockHeight = group ? 2 * (height + seatDepth) + 8 : height + seatDepth;
  const columns = Math.floor((room.widthCm - 2 * WALL_GAP + TABLE_GAP) / (width + TABLE_GAP));
  const rows = Math.ceil(blocks / columns);
  const lastRowHeight = group && (blocks - 1) % columns === 0 ? height + seatDepth : blockHeight;
  const neededDepth = BOARD_SPACE + (rows - 1) * (blockHeight + TABLE_GAP) + lastRowHeight + WALL_GAP;
  if (columns < 1 || room.heightCm < neededDepth) {
    throw new Error("Der Raum ist für diese Vorlage mit 30 Plätzen zu klein.");
  }

  for (let index = 0; index < blocks; index++) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const tablesInRow = Math.min(columns, blocks - row * columns);
    const rowWidth = tablesInRow * (width + TABLE_GAP) - TABLE_GAP;
    const x = (room.widthCm - rowWidth) / 2 + column * (width + TABLE_GAP);
    const y = BOARD_SPACE + row * (blockHeight + TABLE_GAP);
    if (group && index < blocks - 1) {
      addTable(newRoom, { ...DEFAULT_TABLE, x, y: y + seatDepth, rotation: 180 });
      addTable(newRoom, { ...DEFAULT_TABLE, x, y: y + seatDepth + height + 8 });
    } else {
      addTable(newRoom, { ...DEFAULT_TABLE, x, y });
    }
  }
  return newRoom;
}
