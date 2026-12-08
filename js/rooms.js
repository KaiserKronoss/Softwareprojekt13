// Maße und Positionen sind in Zentimetern angegeben.
export const DEFAULT_TABLE = { width: 125, height: 65, seatCount: 2, rotation: 0 };
export const CHAIR_RADIUS = 23;
export const MIN_WIDTH_PER_SEAT = 2 * CHAIR_RADIUS;
export const DIRECTIONS = { 0: "Zur Tafel", 90: "Nach rechts", 180: "Von der Tafel weg", 270: "Nach links" };
export const ROOM_OBJECT_TYPES = {
  board: { label: "Tafel" },
  fluegel: { label: "Flügel", width: 274, height: 156 },
  marimba: { label: "Marimba", width: 200, height: 90 },
  schlagzeug: { label: "Schlagzeug", width: 180, height: 150 },
  lautsprecher: { label: "Lautsprecher", width: 40, height: 40 },
  notenstaender: { label: "Notenständer", width: 75, height: 75 },
  pult: { label: "Pult", width: 80, height: 70 },
  stagebox: { label: "Stagebox", width: 50, height: 25 },
  sitzplatz: { label: "Sitzplatz", width: 50, height: 50 },
  stehplatz: { label: "Stehplatz", width: 60, height: 60 }
};

export function aulaObjectImage(type) {
  return new URL(`../assets/aulasymbole/${type}.PNG`, import.meta.url).href;
}

const WALL_GAP = 6;
const TABLE_GAP = 14;
const TABLE_SNAP_DISTANCE = 12;
const BOARD_SPACE = 68;
const CHAIR_DEPTH = 2 * CHAIR_RADIUS + 3;
const POSITION_EPSILON = 1e-6;

function tableCenterRotation(table) {
  const centerX = table.width / 2;
  const centerY = table.height / 2;
  const angle = table.rotation * Math.PI / 180;
  const cos = Math.round(Math.cos(angle));
  const sin = Math.round(Math.sin(angle));
  return (x, y) => ({
    x: centerX + (x - centerX) * cos - (y - centerY) * sin,
    y: centerY + (x - centerX) * sin + (y - centerY) * cos
  });
}

export function getSeats(room) {
  return room.tables.flatMap(getTableSeats);
}

function getTableSeats(table) {
  const hasGeometry = [table.x, table.y, table.width, table.height, table.rotation].every(Number.isFinite);
  const rotate = hasGeometry ? tableCenterRotation(table) : null;
  return table.seats.map(seat => {
    const roomSeat = { ...seat, tableId: table.id };
    if (rotate && Number.isFinite(seat.x) && Number.isFinite(seat.y)) {
      const { x, y } = rotate(seat.x, seat.y);
      roomSeat.x = table.x + x;
      roomSeat.y = table.y + y;
    }
    return roomSeat;
  });
}

export function getSeatsWithNeighbors(room) {
  const tables = room.tables.map(table => {
    const across = table.rotation % 180 === 0 ? "x" : "y";
    const seats = getTableSeats(table).map(seat => ({ ...seat, neighborSeatIds: new Set() }));
    return { id: table.id, bounds: getTabletopBounds(table), across, seats, neighborTableIds: new Set() };
  });

  for (const [index, first] of tables.entries()) {
    for (let next = index + 1; next < tables.length; next++) {
      const second = tables[next];
      if (touchAlongEdge(first.bounds, second.bounds, "right", "left", "top", "bottom")) {
        connectNeighbors(first, second, "x", "y");
      } else if (touchAlongEdge(first.bounds, second.bounds, "bottom", "top", "left", "right")) {
        connectNeighbors(first, second, "y", "x");
      }
    }
  }

  return tables.flatMap(({ seats, neighborTableIds }) => seats.map(seat => ({ ...seat, neighborTableIds })));
}

function touchAlongEdge(first, second, end, start, overlapStart, overlapEnd) {
  return (Math.abs(first[end] - second[start]) <= POSITION_EPSILON
    || Math.abs(second[end] - first[start]) <= POSITION_EPSILON)
    && Math.min(first[overlapEnd], second[overlapEnd]) - Math.max(first[overlapStart], second[overlapStart])
      > POSITION_EPSILON;
}

function connectNeighbors(first, second, across, row) {
  first.neighborTableIds.add(second.id);
  second.neighborTableIds.add(first.id);
  if (first.across !== across || second.across !== across || !first.seats.length || !second.seats.length) return;

  const start = across === "x" ? "left" : "top";
  const [before, after] = first.bounds[start] < second.bounds[start] ? [first, second] : [second, first];
  const edgeSeat = (seats, direction) => seats.reduce((closest, seat) => (
    direction * seat[across] > direction * closest[across] ? seat : closest
  ));
  const firstSeat = edgeSeat(before.seats, 1);
  const secondSeat = edgeSeat(after.seats, -1);
  // Über die gemeinsame Tischkante zählen nur die beiden Plätze in derselben Sitzreihe.
  if (Math.abs(firstSeat[row] - secondSeat[row]) <= POSITION_EPSILON) {
    firstSeat.neighborSeatIds.add(secondSeat.id);
    secondSeat.neighborSeatIds.add(firstSeat.id);
  }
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
  const rotate = tableCenterRotation(table);
  const minX = Math.min(0, ...table.seats.map(seat => seat.x - CHAIR_RADIUS));
  const maxX = Math.max(table.width, ...table.seats.map(seat => seat.x + CHAIR_RADIUS));
  const minY = Math.min(0, ...table.seats.map(seat => seat.y - CHAIR_RADIUS));
  const maxY = Math.max(table.height, ...table.seats.map(seat => seat.y + CHAIR_RADIUS));
  const corners = [rotate(minX, minY), rotate(minX, maxY), rotate(maxX, minY), rotate(maxX, maxY)];
  const xs = corners.map(point => point.x);
  const ys = corners.map(point => point.y);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

function positionLimits(room, bounds, sizeError = "Der Tisch mit Stühlen passt so nicht in den Raum.") {
  const minX = WALL_GAP - bounds.left;
  const maxX = room.widthCm - WALL_GAP - bounds.right;
  const minY = WALL_GAP - bounds.top;
  const maxY = room.heightCm - WALL_GAP - bounds.bottom;
  if (!(minX <= maxX && minY <= maxY)) throw new Error(sizeError);
  return { minX, maxX, minY, maxY };
}

function clampPosition(x, y, { minX, maxX, minY, maxY }) {
  return { x: Math.max(minX, Math.min(maxX, x)), y: Math.max(minY, Math.min(maxY, y)) };
}

export function fitTablePosition(room, table, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Bitte eine gültige Position eingeben.");
  return clampPosition(x, y, positionLimits(room, getTableBounds(table)));
}

export function getTabletopBounds(table, { x, y } = table) {
  const { left, right, top, bottom } = getTableBounds({ ...table, seats: [] });
  return { left: x + left, right: x + right, top: y + top, bottom: y + bottom };
}

export function defaultBoard(widthCm) {
  const width = Math.min(230, widthCm * 0.4);
  return { id: "board-1", type: "board", x: (widthCm - width) / 2, y: 12, width, height: 42, rotation: 0 };
}

export function getRoomObjects(room) {
  return room.objects ?? [defaultBoard(room.widthCm)];
}

function roomObjectBounds({ x, y, width, height, rotation = 0 }) {
  const offset = rotation % 180 === 0 ? 0 : (width - height) / 2;
  return { left: x + offset, right: x + width - offset, top: y - offset, bottom: y + height + offset };
}

export function fitRoomObject(room, object) {
  const { x, y, width, height, rotation = 0 } = object;
  if (!Object.hasOwn(ROOM_OBJECT_TYPES, object.type) || ![x, y, width, height].every(Number.isFinite)
      || width < 1 || height < 1) {
    throw new Error("Bitte gültige Objektmaße und eine gültige Position eingeben.");
  }
  if (typeof rotation !== "number" || !Object.hasOwn(DIRECTIONS, rotation)) {
    throw new Error("Bitte eine Richtung in 90°-Schritten wählen.");
  }
  const bounds = roomObjectBounds({ x: 0, y: 0, width, height, rotation });
  const limits = positionLimits(room, bounds, "Das Objekt passt so nicht in den Raum.");
  return { ...object, ...clampPosition(x, y, limits), rotation };
}

export function addRoomObject(room, object) {
  const objects = getRoomObjects(room);
  const id = nextId(object.type, new Set(objects.map(item => item.id)));
  const added = fitRoomObject(room, { ...object, id });
  room.objects = [...objects, added];
  return added;
}

function stationaryTableBounds(room, tables) {
  const movingIds = new Set(tables.map(table => table.id));
  return room.tables.filter(table => !movingIds.has(table.id)).map(table => getTabletopBounds(table));
}

function overlaps(first, second) {
  return Math.min(first.right, second.right) - Math.max(first.left, second.left) > POSITION_EPSILON
    && Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top) > POSITION_EPSILON;
}

function seatBounds(seat) {
  return {
    left: seat.x - CHAIR_RADIUS, right: seat.x + CHAIR_RADIUS,
    top: seat.y - CHAIR_RADIUS, bottom: seat.y + CHAIR_RADIUS
  };
}

function placementError(obstacles, occupied, tables) {
  if (obstacles.length && getSeats({ tables }).some(seat => obstacles.some(box => overlaps(seatBounds(seat), box)))) {
    return "Ein Sitzplatz überlappt ein Raumobjekt.";
  }

  const bounds = [...occupied];
  for (const table of tables) {
    const box = getTabletopBounds(table);
    if (obstacles.some(obstacle => overlaps(box, obstacle))) return "Eine Tischplatte überlappt ein Raumobjekt.";
    if (bounds.some(other => overlaps(box, other))) return "Tischplatten überlappen sich.";
    bounds.push(box);
  }
  return "";
}

export function getTablePlacementError(room, tables) {
  return placementError(getRoomObjects(room).map(roomObjectBounds), stationaryTableBounds(room, tables), tables);
}

export function getRoomObjectPlacementError(room, object) {
  const { label } = ROOM_OBJECT_TYPES[object.type];
  const box = roomObjectBounds(object);
  if (getSeats(room).some(seat => overlaps(box, seatBounds(seat)))) return `${label} überlappt einen Sitzplatz.`;
  if (room.tables.some(table => overlaps(box, getTabletopBounds(table)))) return `${label} überlappt eine Tischplatte.`;
  if (getRoomObjects(room).some(other => other.id !== object.id && overlaps(box, roomObjectBounds(other)))) {
    return "Raumobjekte überlappen sich.";
  }
  return "";
}

export function getRoomPlacementConflicts(room) {
  const tableIds = new Set();
  const objectIds = new Set();
  const objects = getRoomObjects(room).map(object => ({ id: object.id, ...roomObjectBounds(object) }));
  const seats = getSeats(room).map(seat => ({ tableId: seat.tableId, ...seatBounds(seat) }));
  const bounds = room.tables.map(table => ({ id: table.id, ...getTabletopBounds(table) }))
    .sort((a, b) => a.left - b.left);

  for (const [index, object] of objects.entries()) {
    for (const seat of seats) {
      if (!overlaps(object, seat)) continue;
      objectIds.add(object.id);
      tableIds.add(seat.tableId);
    }
    for (const table of bounds) {
      if (!overlaps(object, table)) continue;
      objectIds.add(object.id);
      tableIds.add(table.id);
    }
    for (let next = index + 1; next < objects.length; next++) {
      if (!overlaps(object, objects[next])) continue;
      objectIds.add(object.id);
      objectIds.add(objects[next].id);
    }
  }
  for (const [index, box] of bounds.entries()) {
    for (let next = index + 1; next < bounds.length && bounds[next].left < box.right; next++) {
      const other = bounds[next];
      if (!overlaps(box, other)) continue;
      tableIds.add(box.id);
      tableIds.add(other.id);
    }
  }
  return { tableIds, objectIds };
}

function requireTablePlacement(room, tables) {
  const error = getTablePlacementError(room, tables);
  if (error) throw new Error(error);
}

function closerOffset(first, second) {
  return Math.abs(first) <= Math.abs(second) ? first : second;
}

export function snapTableMovement(room, tables, x, y) {
  const bounds = tables.map(table => {
    const box = getTableBounds(table);
    return { left: table.x + box.left, right: table.x + box.right,
      top: table.y + box.top, bottom: table.y + box.bottom };
  });
  const { minX, maxX, minY, maxY } = positionLimits(room, {
    left: Math.min(...bounds.map(box => box.left)),
    right: Math.max(...bounds.map(box => box.right)),
    top: Math.min(...bounds.map(box => box.top)),
    bottom: Math.max(...bounds.map(box => box.bottom))
  });
  const fitMovement = (x, y) => ({
    x: Math.max(minX, Math.min(maxX, x)),
    y: Math.max(minY, Math.min(maxY, y))
  });
  const position = fitMovement(x, y);
  const obstacles = getRoomObjects(room).map(roomObjectBounds);
  const targets = stationaryTableBounds(room, tables);
  let bestPosition;
  let bestDistance = Infinity;

  function movementError({ x, y }) {
    const movedTables = tables.map(table => ({ ...table, x: table.x + x, y: table.y + y }));
    return placementError(obstacles, targets, movedTables);
  }

  function considerSnap(axis, edgeOffset, alignmentOffset) {
    const distance = Math.abs(edgeOffset);
    if (distance > TABLE_SNAP_DISTANCE || distance >= bestDistance) return;

    const alignment = Math.abs(alignmentOffset) <= TABLE_SNAP_DISTANCE ? alignmentOffset : 0;
    const candidate = {
      x: position.x + (axis === "x" ? edgeOffset : alignment),
      y: position.y + (axis === "y" ? edgeOffset : alignment)
    };
    let fitted = fitMovement(candidate.x, candidate.y);
    if (Math.abs(fitted[axis] - candidate[axis]) > POSITION_EPSILON) return;
    if (movementError(fitted)) {
      if (!alignment) return;
      const otherAxis = axis === "x" ? "y" : "x";
      fitted = { ...fitted, [otherAxis]: position[otherAxis] };
      if (movementError(fitted)) return;
    }

    bestPosition = fitted;
    bestDistance = distance;
  }

  for (const table of tables) {
    const moving = getTabletopBounds(table, { x: table.x + position.x, y: table.y + position.y });
    for (const target of targets) {
      if (moving.top < target.bottom && moving.bottom > target.top) {
        considerSnap("x", closerOffset(target.left - moving.right, target.right - moving.left),
          closerOffset(target.top - moving.top, target.bottom - moving.bottom));
      }
      if (moving.left < target.right && moving.right > target.left) {
        considerSnap("y", closerOffset(target.top - moving.bottom, target.bottom - moving.top),
          closerOffset(target.left - moving.left, target.right - moving.right));
      }
    }
  }

  return bestPosition ? { ...bestPosition, error: "" } : { ...position, error: movementError(position) };
}

export function resizeRoom(room, name, widthCm, heightCm) {
  checkRoomSize(widthCm, heightCm);
  const newRoom = { name, widthCm, heightCm, tables: [], objects: [] };
  newRoom.objects = getRoomObjects(room).map(object => fitRoomObject(newRoom, object));
  // Erst alle Positionen prüfen, damit die Größenänderung nur vollständig übernommen wird.
  newRoom.tables = room.tables.map(table => ({
    ...table,
    ...fitTablePosition(newRoom, table, table.x, table.y)
  }));
  if (widthCm !== room.widthCm || heightCm !== room.heightCm) {
    requireTablePlacement(newRoom, newRoom.tables);
  }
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
  const occupied = room.tables.map(other => {
    const box = getTableBounds(other);
    return { left: other.x + box.left, right: other.x + box.right,
      top: other.y + box.top, bottom: other.y + box.bottom };
  });

  occupied.push(...getRoomObjects(room).map(roomObjectBounds));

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
  requireTablePlacement(room, [newTable]);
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
  const fitted = rotateTableAndFit(room, updated, rotation - table.rotation);
  requireTablePlacement(room, [fitted]);
  return fitted;
}

// In den Vorlagen ist x/y die linke obere Ecke der sichtbaren Tischplatte.
// Das Raummodell dreht den Tisch dagegen um seine Mitte.
function layoutTable(x, y, rotation = 0) {
  const quarterTurn = rotation === 90 || rotation === 270;
  const offset = quarterTurn ? (DEFAULT_TABLE.width - DEFAULT_TABLE.height) / 2 : 0;
  return { ...DEFAULT_TABLE, x: x - offset, y: y + offset, rotation };
}

function layoutGap(space, itemSize, count, preferredGap) {
  if (count < 2) return 0;
  return Math.max(0, Math.min(preferredGap, Math.floor((space - count * itemSize) / (count - 1))));
}

function layoutGrid(count, columns, columnPitch, rowPitch) {
  return Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / columns);
    const column = index % columns;
    const rowCount = Math.min(columns, count - row * columns);
    return { x: (column - (rowCount - 1) / 2) * columnPitch, y: row * rowPitch };
  });
}

function rowLayout(availableWidth, availableDepth, preferredColumnGap) {
  const { width, height } = DEFAULT_TABLE;
  const count = 15;
  const tableDepth = height + CHAIR_DEPTH;
  const maxColumns = Math.max(1, Math.floor(availableWidth / width));
  const preferredRows = Math.max(1, Math.floor((availableDepth + TABLE_GAP) / (tableDepth + TABLE_GAP)));
  const columns = Math.min(maxColumns, Math.max(3, Math.ceil(count / preferredRows)));
  const rows = Math.ceil(count / columns);
  const columnGap = layoutGap(availableWidth, width, columns, preferredColumnGap);
  const rowGap = layoutGap(availableDepth, tableDepth, rows, TABLE_GAP);

  return layoutGrid(count, columns, width + columnGap, tableDepth + rowGap)
    .map(({ x, y }) => layoutTable(x, y));
}

function groupLayout(availableWidth, availableDepth) {
  const { width, height } = DEFAULT_TABLE;
  const count = 5;
  const groupWidth = 2 * (height + CHAIR_DEPTH);
  const groupDepth = width + height + CHAIR_DEPTH;
  const maxColumns = Math.max(1, Math.floor(availableWidth / groupWidth));
  const maxRows = Math.max(1, Math.floor(availableDepth / groupDepth));
  const columns = Math.min(maxColumns, Math.max(3, Math.ceil(count / maxRows)));
  const rows = Math.ceil(count / columns);
  const columnGap = layoutGap(availableWidth, groupWidth, columns, 45);
  const rowGap = layoutGap(availableDepth, groupDepth, rows, 60);

  return layoutGrid(count, columns, groupWidth + columnGap, groupDepth + rowGap)
    .flatMap(({ x, y }) => [
      layoutTable(x, y, 90),
      layoutTable(x + height, y, 270),
      layoutTable(x + height - width / 2, y + width)
    ]);
}

function eLayout(availableWidth, availableDepth) {
  const { width, height } = DEFAULT_TABLE;
  const armDepth = height + CHAIR_DEPTH;
  const middleAisle = layoutGap(availableWidth, width + armDepth, 2, 130);
  const oppositeArm = height + width + middleAisle;
  const preferredArmGap = (4 * width - height) / 3 - armDepth;
  const armPitch = armDepth + layoutGap(availableDepth, armDepth, 4, preferredArmGap);
  return [0, 1, 2, 3].flatMap(index => [
    layoutTable(0, index * width, 90),
    layoutTable(height, index * armPitch),
    layoutTable(oppositeArm, index * armPitch),
    layoutTable(oppositeArm + width, index * width, 270)
  ]);
}

const layouts = {
  rows: (width, depth) => rowLayout(width, depth, 0),
  groups: groupLayout,
  exam: (width, depth) => rowLayout(width, depth, 160),
  e: eLayout
};

export function createLayout(room, layout) {
  const newRoom = { ...room, tables: [], objects: getRoomObjects(room).map(object => fitRoomObject(room, object)) };
  if (layout === "empty") return newRoom;
  if (!Object.hasOwn(layouts, layout)) throw new Error("Bitte eine gültige Vorlage auswählen.");

  const availableWidth = room.widthCm - 2 * WALL_GAP;
  const availableDepth = room.heightCm - BOARD_SPACE - WALL_GAP;
  const tables = layouts[layout](availableWidth, availableDepth);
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
