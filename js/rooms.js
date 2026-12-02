// Maße und Positionen sind in Zentimetern angegeben.
export const DEFAULT_TABLE = { width: 125, height: 65, seatCount: 2, rotation: 0 };
export const CHAIR_RADIUS = 23;
export const MIN_WIDTH_PER_SEAT = 2 * CHAIR_RADIUS;
export const DIRECTIONS = { 0: "Zur Tafel", 90: "Nach rechts", 180: "Von der Tafel weg", 270: "Nach links" };

const WALL_GAP = 6;
const TABLE_GAP = 14;
const BOARD_SPACE = 68;
const CHAIR_DEPTH = 2 * CHAIR_RADIUS + 3;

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
  const tableArea = tableData.width * (tableData.height + CHAIR_DEPTH);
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

// In den Vorlagen ist x/y die linke obere Ecke der sichtbaren Tischplatte.
// Das Raummodell dreht den Tisch dagegen um seine Mitte.
function layoutTable(x, y, rotation = 0) {
  const quarterTurn = rotation === 90 || rotation === 270;
  const offset = quarterTurn ? (DEFAULT_TABLE.width - DEFAULT_TABLE.height) / 2 : 0;
  return { ...DEFAULT_TABLE, x: x - offset, y: y + offset, rotation };
}

function rowLayout(columnGap) {
  const { width, height } = DEFAULT_TABLE;
  const rowPitch = height + CHAIR_DEPTH + TABLE_GAP;
  return Array.from({ length: 5 }, (_, row) =>
    [0, 1, 2].map(column => layoutTable(column * (width + columnGap), row * rowPitch))
  ).flat();
}

// function groupLayout() {
//   const { width, height } = DEFAULT_TABLE;
//   const groupPitchX = width + height + CHAIR_DEPTH + 45;
//   const groupPitchY = 2 * (height + CHAIR_DEPTH) + 125;
//   return [3, 2].flatMap((groups, row) => Array.from({ length: groups }, (_, column) => {
//     const x = (column - (groups - 1) / 2) * groupPitchX;
//     const y = row * groupPitchY;
//     return [
//       layoutTable(x, y, 180),
//       layoutTable(x, y + height),
//       layoutTable(x + width, y + height - width / 2, 270)
//     ];
//   }).flat());
// }

function groupLayout() {
  const { width, height } = DEFAULT_TABLE;

  const groupPitchX = width + height + CHAIR_DEPTH + 45;
  const groupPitchY = 2 * (height + CHAIR_DEPTH) + 125;

  return [3, 2].flatMap((groups, row) =>
    Array.from({ length: groups }, (_, column) => {
      const x = (column - (groups - 1) / 2) * groupPitchX;
      const y = row * groupPitchY;

      const tables = [
        { x, y, rotation: 180 },
        { x, y: y + height, rotation: 0 },
        {
          x: x + width,
          y: y + height - width / 2,
          rotation: 270
        }
      ];

      // Tatsächliche Abmessungen abhängig von der Drehung
      const getSize = rotation =>
        Math.abs(rotation % 180) === 90
          ? { width: height, height: width }
          : { width, height };

      // Begrenzungsrahmen der gesamten Gruppe
      const bounds = tables.map(table => {
        const size = getSize(table.rotation);
        return {
          left: table.x,
          right: table.x + size.width,
          top: table.y,
          bottom: table.y + size.height
        };
      });

      const centerX =
        (Math.min(...bounds.map(b => b.left)) +
         Math.max(...bounds.map(b => b.right))) / 2;

      const centerY =
        (Math.min(...bounds.map(b => b.top)) +
         Math.max(...bounds.map(b => b.bottom))) / 2;

      // Gesamte Gruppe 90° im Uhrzeigersinn drehen
      return tables.map(table => {
        const oldSize = getSize(table.rotation);

        const cx = table.x + oldSize.width / 2;
        const cy = table.y + oldSize.height / 2;

        const dx = cx - centerX;
        const dy = cy - centerY;

        const rotatedX = centerX - dy;
        const rotatedY = centerY + dx;

        const rotation = (table.rotation + 90) % 360;
        const newSize = getSize(rotation);

        return layoutTable(
          rotatedX - newSize.width / 2,
          rotatedY - newSize.height / 2,
          rotation
        );
      });
    }).flat()
  );
}

function eLayout() {
  const { width, height } = DEFAULT_TABLE;
  const middleAisle = 130;
  const oppositeArm = height + width + middleAisle;
  const armPitch = (4 * width - height) / 3;
  return [0, 1, 2, 3].flatMap(index => [
    layoutTable(0, index * width, 90),
    layoutTable(height, index * armPitch),
    layoutTable(oppositeArm, index * armPitch),
    layoutTable(oppositeArm + width, index * width, 270)
  ]);
}

const layouts = {
  rows: () => rowLayout(0),
  groups: groupLayout,
  exam: () => rowLayout(160),
  e: eLayout
};

export function createLayout(room, layout) {
  const newRoom = { ...room, tables: [] };
  if (layout === "empty") return newRoom;
  if (!Object.hasOwn(layouts, layout)) throw new Error("Bitte eine gültige Vorlage auswählen.");

  const tables = layouts[layout]();
  const { width, height, seatCount } = DEFAULT_TABLE;
  const seats = makeSeats(newRoom, width, height, seatCount);
  const bounds = tables.map(table => {
    const box = getTableBounds({ ...table, seats });
    return {
      left: table.x + box.left, right: table.x + box.right,
      top: table.y + box.top, bottom: table.y + box.bottom
    };
  });
  const left = Math.min(...bounds.map(box => box.left));
  const top = Math.min(...bounds.map(box => box.top));
  const layoutWidth = Math.max(...bounds.map(box => box.right)) - left;
  const layoutDepth = Math.max(...bounds.map(box => box.bottom)) - top;
  const minWidth = layoutWidth + 2 * WALL_GAP;
  const minDepth = layoutDepth + BOARD_SPACE + WALL_GAP;
  if (room.widthCm < minWidth || room.heightCm < minDepth) {
    throw new Error(`Diese Vorlage braucht mindestens ${Math.ceil(minWidth)} cm Breite und ${Math.ceil(minDepth)} cm Tiefe.`);
  }

  const offsetX = WALL_GAP + (room.widthCm - minWidth) / 2 - left;
  const offsetY = BOARD_SPACE + (room.heightCm - minDepth) / 2 - top;
  for (const table of tables) {
    addTable(newRoom, { ...table, x: table.x + offsetX, y: table.y + offsetY });
  }
  return newRoom;
}
