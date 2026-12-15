import { overlaps, POSITION_EPSILON, ROOM_OBJECT_FOOTPRINTS } from "./room-footprints.js";

// Maße und Positionen sind in Zentimetern angegeben.
export const DEFAULT_TABLE = { width: 125, height: 65, seatCount: 2, rotation: 0 };
export const DEFAULT_LAYOUT_TABLE_COUNTS = { rows: 15, groups: 15, exam: 15, e: 16 };
export const AULA_STAGE = { name: "Aulabühne", widthCm: 1070, heightCm: 640 };
export const AULA_LAYOUTS = {
  ensemble: "Ensemble mit Percussion",
  "ensemble-shared": "Zwei Stühle pro Notenpult",
  "ensemble-single": "Ein Stuhl pro Notenpult"
};
export const CHAIR_RADIUS = 23;
export const CHAIR_LINE_HALF_LENGTH = 16;
export const CHAIR_LINE_OFFSET_Y = -18;
export const CHAIR_LINE_WIDTH = 6;
export const MIN_WIDTH_PER_SEAT = 2 * CHAIR_RADIUS;
export const DIRECTIONS = { 0: "Zur Tafel", 90: "Nach rechts", 180: "Von der Tafel weg", 270: "Nach links" };
export const ROOM_OBJECT_TYPES = {
  board: { label: "Tafel", category: "room" },
  door: { label: "Tür", width: 90, height: 90, category: "room" },
  cabinet: { label: "Schrank", width: 100, height: 45, category: "room" },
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

const WALL_GAP = 6;
const TABLE_GAP = 14;
const TABLE_SNAP_DISTANCE = 12;
const ALIGNMENT_GRID_STEP = 50;
const ALIGNMENT_SNAP_DISTANCE = 2;
const BOARD_SPACE = 68;
const CHAIR_DEPTH = 2 * CHAIR_RADIUS + 3;

function rotateAroundCenter({ width, height, rotation = 0 }) {
  const centerX = width / 2;
  const centerY = height / 2;
  const angle = rotation * Math.PI / 180;
  const cos = Math.round(Math.cos(angle));
  const sin = Math.round(Math.sin(angle));
  return (x, y) => ({
    x: centerX + (x - centerX) * cos - (y - centerY) * sin,
    y: centerY + (x - centerX) * sin + (y - centerY) * cos
  });
}

export function getSeats(room) {
  return [...room.tables.flatMap(getTableSeats), ...getStandaloneSeats(room)];
}

export function isStandaloneSeat({ type }) {
  return type === "sitzplatz" || type === "stehplatz";
}

function getStandaloneSeats(room) {
  const stage = isAulaStage(room);
  return getRoomObjects(room).filter(isStandaloneSeat).map(({ id, x, y, width, height }) => ({
    id, x: x + width / 2, y: y + height / 2,
    ...(stage ? { frontDepth: room.heightCm - y - height / 2 } : {})
  }));
}

function getTableSeats(table) {
  const hasGeometry = [table.x, table.y, table.width, table.height, table.rotation].every(Number.isFinite);
  const rotate = hasGeometry ? rotateAroundCenter(table) : null;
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

  const chairs = getStandaloneSeats(room).map(seat => ({ ...seat, neighborSeatIds: new Set() }));
  for (const [index, first] of chairs.entries()) {
    for (let next = index + 1; next < chairs.length; next++) {
      const second = chairs[next];
      if (Math.hypot(first.x - second.x, first.y - second.y) > 70) continue;
      first.neighborSeatIds.add(second.id);
      second.neighborSeatIds.add(first.id);
    }
  }
  return [
    ...tables.flatMap(({ seats, neighborTableIds }) => seats.map(seat => ({ ...seat, neighborTableIds }))),
    ...chairs.map(seat => ({ ...seat, neighborTableIds: seat.neighborSeatIds }))
  ];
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

// Das Rechteck um Tisch und Stühle mitdrehen. Standardmäßig zählt die Stellfläche der Stühle.
export function getTableBounds(table, getSeatBounds = seatBounds) {
  const rotate = rotateAroundCenter(table);
  const seats = table.seats.map(getSeatBounds);
  const minX = Math.min(0, ...seats.map(seat => seat.left));
  const maxX = Math.max(table.width, ...seats.map(seat => seat.right));
  const minY = Math.min(0, ...seats.map(seat => seat.top));
  const maxY = Math.max(table.height, ...seats.map(seat => seat.bottom));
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

export function getChairBounds(seat) {
  const radius = CHAIR_LINE_WIDTH / 2;
  const centerY = seat.y + CHAIR_LINE_OFFSET_Y;
  return {
    left: seat.x - CHAIR_LINE_HALF_LENGTH - radius,
    right: seat.x + CHAIR_LINE_HALF_LENGTH + radius,
    top: centerY - radius,
    bottom: centerY + radius
  };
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

function roomObjectCollisionShape(object) {
  const bounds = roomObjectBounds(object);
  const footprint = ROOM_OBJECT_FOOTPRINTS[object.type];
  if (!footprint) return bounds;

  const rotate = rotateAroundCenter(object);
  const polygons = footprint.map(part => part.map(([x, y]) => {
    const point = rotate(x * object.width, y * object.height);
    return [point.x + object.x, point.y + object.y];
  }));
  return { ...bounds, polygons };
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
  const id = nextId(object.type, new Set([...objects, ...getSeats(room)].map(item => item.id)));
  const added = fitRoomObject(room, { ...object, id });
  room.objects = [...objects, added];
  return added;
}

export function fitRoomItem(room, item) {
  if (item.type === "table") return { ...item, ...fitTablePosition(room, item, item.x, item.y) };
  return fitRoomObject(room, item);
}

export function getRoomItemsForMovement(room, items, dx, dy) {
  if (items.length === 1) {
    const [item] = items;
    const draft = { ...item, x: item.x + dx, y: item.y + dy };
    const [positioned] = snapRoomItemsToGrid(room, [fitRoomItem(room, draft)]);
    return [positioned.type === "table" ? snapTablePosition(room, positioned) : positioned];
  }

  const movementLimits = items.map(item => {
    const bounds = item.type === "table" ? getTableBounds(item) : roomObjectBounds({ ...item, x: 0, y: 0 });
    const { minX, maxX, minY, maxY } = positionLimits(room, bounds);
    return { minX: minX - item.x, maxX: maxX - item.x, minY: minY - item.y, maxY: maxY - item.y };
  });
  const limits = {
    minX: Math.max(...movementLimits.map(limits => limits.minX)),
    maxX: Math.min(...movementLimits.map(limits => limits.maxX)),
    minY: Math.max(...movementLimits.map(limits => limits.minY)),
    maxY: Math.min(...movementLimits.map(limits => limits.maxY))
  };
  const fit = (x, y) => clampPosition(x, y, limits);
  const offset = fit(dx, dy);
  const positionItems = ({ x, y }) => items.map(item => ({ ...item, x: item.x + x, y: item.y + y }));
  const positioned = snapRoomItemsToGrid(room, positionItems(offset));
  const movingTables = items.filter(item => item.type === "table");
  if (!movingTables.length) return positioned;

  const gridOffset = { x: positioned[0].x - items[0].x, y: positioned[0].y - items[0].y };
  const movingTabletops = positioned.filter(item => item.type === "table").map(table => getTabletopBounds(table));
  const targets = stationaryTableShapes(room, movingTables);

  function canPlace(candidate) {
    const updated = roomWithItemPositions(room, positionItems(candidate));
    const { tableIds, objectIds } = getRoomPlacementConflicts(updated);
    return items.every(item => !(item.type === "table" ? tableIds : objectIds).has(item.id));
  }

  return positionItems(snapToTables(gridOffset, movingTabletops, targets, fit, canPlace));
}

export function roomWithItemPositions(room, items) {
  const tablePositions = new Map();
  const objectPositions = new Map();
  for (const { id, type, x, y } of items) {
    const positions = type === "table" ? tablePositions : objectPositions;
    positions.set(id, { x, y });
  }

  function applyPositions(items, positions) {
    return items.map(item => positions.has(item.id) ? { ...item, ...positions.get(item.id) } : item);
  }

  const updated = { ...room };
  if (tablePositions.size) updated.tables = applyPositions(room.tables, tablePositions);
  if (objectPositions.size) updated.objects = applyPositions(getRoomObjects(room), objectPositions);
  return updated;
}

export function getRoomAlignmentGuides(room, items) {
  const moving = items.map(item => getTabletopBounds(item));

  function guide(axis, low, high, toScale) {
    const start = Math.min(...moving.map(bounds => bounds[low]));
    const end = Math.max(...moving.map(bounds => bounds[high]));
    const value = (start + end) / 2;
    const centimeters = toScale(value);
    const aligned = Math.abs(centimeters - nearestGridMark(centimeters)) <= POSITION_EPSILON;
    return { axis, value, centimeters, aligned };
  }

  return [
    guide("x", "left", "right", value => value),
    guide("y", "top", "bottom", value => room.heightCm - value)
  ];
}

function nearestGridMark(centimeters) {
  return Math.round(centimeters / ALIGNMENT_GRID_STEP) * ALIGNMENT_GRID_STEP;
}

export function snapRoomItemsToGrid(room, items) {
  function snapOffset(centimeters) {
    const difference = nearestGridMark(centimeters) - centimeters;
    return Math.abs(difference) < ALIGNMENT_SNAP_DISTANCE - POSITION_EPSILON ? difference : 0;
  }
  const [horizontal, vertical] = getRoomAlignmentGuides(room, items);
  const dx = snapOffset(horizontal.centimeters);
  const dy = -snapOffset(vertical.centimeters);
  if (!dx && !dy) return items;

  function tryOffset(x, y) {
    if (!x && !y) return undefined;
    const updated = items.map(item => ({ ...item, x: item.x + x, y: item.y + y }));
    for (const item of updated) {
      const fitted = fitRoomItem(room, item);
      if (Math.abs(fitted.x - item.x) > POSITION_EPSILON || Math.abs(fitted.y - item.y) > POSITION_EPSILON) return undefined;
    }
    if (updated.length === 1) return getRoomItemPlacementError(room, updated[0]) ? undefined : updated;
    const { tableIds, objectIds } = getRoomPlacementConflicts(roomWithItemPositions(room, updated));
    return updated.some(item => (item.type === "table" ? tableIds : objectIds).has(item.id)) ? undefined : updated;
  }

  const snapped = tryOffset(dx, dy);
  if (snapped) return snapped;
  if (dx && dy) return tryOffset(dx, 0) ?? tryOffset(0, dy) ?? items;
  return items;
}

export function updateRoomItemDimensions(room, { tableIds, objectIds }, dimensions) {
  const selectedTables = new Set(tableIds);
  const selectedObjects = new Set(objectIds);
  const updated = {
    ...room,
    tables: room.tables.map(table => {
      if (!selectedTables.has(table.id)) return table;
      const resized = { ...table, ...dimensions };
      const seatCount = table.seats.length;
      checkTableSize({ ...resized, seatCount });
      resized.seats = getTableSeatPositions(resized.width, resized.height, seatCount)
        .map((seat, index) => ({ ...seat, id: table.seats[index].id }));
      return { ...resized, ...fitTablePosition(room, resized, table.x, table.y) };
    }),
    objects: getRoomObjects(room).map(object => (
      selectedObjects.has(object.id) ? fitRoomObject(room, { ...object, ...dimensions }) : object
    ))
  };
  for (const table of updated.tables) {
    if (!selectedTables.has(table.id)) continue;
    const error = getTablePlacementError(updated, [table]);
    if (error) throw new Error(error);
  }
  for (const object of updated.objects) {
    if (!selectedObjects.has(object.id)) continue;
    const error = getRoomObjectPlacementError(updated, object);
    if (error) throw new Error(error);
  }
  return updated;
}

function tableCollisionShape(table) {
  const tabletop = getTabletopBounds(table);
  const rotate = rotateAroundCenter(table);
  const chairs = table.seats.map(seat => {
    const { left, right, top, bottom } = getChairBounds(seat);
    // Bei 90°-Schritten bleiben gegenüberliegende Ecken die Grenzen des Rechtecks.
    const first = rotate(left, top);
    const second = rotate(right, bottom);
    return {
      left: table.x + Math.min(first.x, second.x),
      right: table.x + Math.max(first.x, second.x),
      top: table.y + Math.min(first.y, second.y),
      bottom: table.y + Math.max(first.y, second.y)
    };
  });
  return {
    id: table.id, tabletop, chairs,
    left: Math.min(tabletop.left, ...chairs.map(chair => chair.left)),
    right: Math.max(tabletop.right, ...chairs.map(chair => chair.right)),
    top: Math.min(tabletop.top, ...chairs.map(chair => chair.top)),
    bottom: Math.max(tabletop.bottom, ...chairs.map(chair => chair.bottom))
  };
}

function stationaryTableShapes(room, tables) {
  const movingIds = new Set(tables.map(table => table.id));
  return room.tables.filter(table => !movingIds.has(table.id)).map(tableCollisionShape);
}

function seatBounds(seat) {
  return {
    left: seat.x - CHAIR_RADIUS, right: seat.x + CHAIR_RADIUS,
    top: seat.y - CHAIR_RADIUS, bottom: seat.y + CHAIR_RADIUS
  };
}

function tableCollisionError(first, second) {
  if (!overlaps(first, second)) return "";
  if (overlaps(first.tabletop, second.tabletop)) return "Tischplatten überlappen sich.";
  if (first.chairs.some(chair => overlaps(chair, second.tabletop))
    || second.chairs.some(chair => overlaps(chair, first.tabletop))) return "Ein Stuhl überlappt eine Tischplatte.";
  if (first.chairs.some(chair => second.chairs.some(other => overlaps(chair, other)))) return "Stühle überlappen sich.";
  return "";
}

function placementError(obstacles, occupied, tables) {
  const shapes = tables.map(tableCollisionShape);
  if (shapes.some(table => table.chairs.some(chair => obstacles.some(obstacle => overlaps(chair, obstacle))))) {
    return "Ein Sitzplatz überlappt ein Raumobjekt.";
  }

  const checked = [...occupied];
  for (const table of shapes) {
    if (obstacles.some(obstacle => overlaps(table.tabletop, obstacle))) return "Eine Tischplatte überlappt ein Raumobjekt.";
    for (const other of checked) {
      const error = tableCollisionError(table, other);
      if (error) return error;
    }
    checked.push(table);
  }
  return "";
}

export function getTablePlacementError(room, tables) {
  return placementError(getRoomObjects(room).map(roomObjectCollisionShape), stationaryTableShapes(room, tables), tables);
}

export function getRoomObjectPlacementError(room, object) {
  const { label } = ROOM_OBJECT_TYPES[object.type];
  const shape = roomObjectCollisionShape(object);
  const tables = room.tables.map(tableCollisionShape);
  if (tables.some(table => table.chairs.some(chair => overlaps(shape, chair)))) return `${label} überlappt einen Sitzplatz.`;
  if (tables.some(table => overlaps(shape, table.tabletop))) return `${label} überlappt eine Tischplatte.`;
  if (getRoomObjects(room).some(other => other.id !== object.id && overlaps(shape, roomObjectCollisionShape(other)))) {
    return "Raumobjekte überlappen sich.";
  }
  return "";
}

export function getRoomItemPlacementError(room, item) {
  return item.type === "table"
    ? getTablePlacementError(room, [item])
    : getRoomObjectPlacementError(room, item);
}

function closerOffset(first, second) {
  return Math.abs(first) <= Math.abs(second) ? first : second;
}

function snapToTables(position, movingTabletops, targets, fit, canPlace) {
  let bestPosition = position;
  let bestDistance = Infinity;

  function considerSnap(axis, edgeOffset, alignmentOffset) {
    const distance = Math.abs(edgeOffset);
    if (distance > TABLE_SNAP_DISTANCE || distance >= bestDistance) return;

    const alignment = Math.abs(alignmentOffset) <= TABLE_SNAP_DISTANCE ? alignmentOffset : 0;
    const candidate = {
      x: position.x + (axis === "x" ? edgeOffset : alignment),
      y: position.y + (axis === "y" ? edgeOffset : alignment)
    };
    let fitted = fit(candidate.x, candidate.y);
    if (Math.abs(fitted[axis] - candidate[axis]) > POSITION_EPSILON) return;
    if (!canPlace(fitted)) {
      if (!alignment) return;
      fitted = { ...position, [axis]: fitted[axis] };
      if (!canPlace(fitted)) return;
    }

    bestPosition = fitted;
    bestDistance = distance;
  }

  for (const moving of movingTabletops) {
    for (const { tabletop: target } of targets) {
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

  return bestPosition;
}

export function snapTablePosition(room, table) {
  const fit = (x, y) => fitTablePosition(room, table, x, y);
  const position = fit(table.x, table.y);
  const targets = stationaryTableShapes(room, [table]);
  const obstacles = getRoomObjects(room).map(roomObjectCollisionShape);
  const canPlace = candidate => !placementError(obstacles, targets, [{ ...table, ...candidate }]);
  const snapped = snapToTables(position, [getTabletopBounds(table, position)], targets, fit, canPlace);
  return { ...table, ...snapped };
}

export function getRoomPlacementConflicts(room) {
  const tableIds = new Set();
  const objectIds = new Set();
  const objects = getRoomObjects(room).map(object => ({ id: object.id, ...roomObjectCollisionShape(object) }));
  const tables = room.tables.map(tableCollisionShape).sort((a, b) => a.left - b.left);
  let message = "";

  for (const [index, object] of objects.entries()) {
    for (const table of tables) {
      const chairOverlap = table.chairs.some(chair => overlaps(object, chair));
      if (!chairOverlap && !overlaps(object, table.tabletop)) continue;
      objectIds.add(object.id);
      tableIds.add(table.id);
      message ||= chairOverlap ? "Ein Sitzplatz überlappt ein Raumobjekt." : "Eine Tischplatte überlappt ein Raumobjekt.";
    }
    for (let next = index + 1; next < objects.length; next++) {
      const other = objects[next];
      if (!overlaps(object, other)) continue;
      objectIds.add(object.id);
      objectIds.add(other.id);
      message ||= "Raumobjekte überlappen sich.";
    }
  }
  for (const [index, table] of tables.entries()) {
    for (let next = index + 1; next < tables.length && tables[next].left < table.right; next++) {
      const other = tables[next];
      const error = tableCollisionError(table, other);
      if (!error) continue;
      tableIds.add(table.id);
      tableIds.add(other.id);
      message ||= error;
    }
  }
  return { tableIds, objectIds, message };
}

function requireTablePlacement(room, tables) {
  const error = getTablePlacementError(room, tables);
  if (error) throw new Error(error);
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

export function getTableSeatPositions(width, height, seatCount) {
  return Array.from({ length: seatCount }, (_, index) => ({
    x: (index + 0.5) * width / seatCount,
    y: height + CHAIR_RADIUS + 3
  }));
}

function makeSeats(room, width, height, seatCount, previousSeats = []) {
  const seatIds = new Set(getSeats(room).map(seat => seat.id));
  return getTableSeatPositions(width, height, seatCount).map((position, index) => ({
    id: previousSeats[index]?.id ?? nextId("seat", seatIds),
    ...position
  }));
}

function findFreePosition(room, table) {
  const bounds = getTableBounds(table);
  const { minX, maxX, minY, maxY } = positionLimits(room, bounds);
  const occupied = room.tables.map(other => {
    const box = getTableBounds(other);
    return { left: other.x + box.left, right: other.x + box.right,
      top: other.y + box.top, bottom: other.y + box.bottom };
  });

  occupied.push(...getRoomObjects(room).map(roomObjectCollisionShape));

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
      const position = { left: x + bounds.left, right: x + bounds.right, top: y + bounds.top, bottom: y + bounds.bottom };
      if (!occupied.some(shape => overlaps(position, shape))) return { x, y };
    }
  }
  throw new Error("Für diesen Tisch ist kein freier Platz vorhanden. Maße ändern oder einen Tisch verschieben.");
}

// Wie bei Benedikt wird zuerst das Tischobjekt erstellt und dann in die Tischliste eingefügt.
export function newTable(state, tableData = DEFAULT_TABLE, { allowOverlap = false } = {}) {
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
  if (!allowOverlap) requireTablePlacement(room, [newTable]);
  state.room.tables.push(newTable);
  return newTable;
}

export function addTable(room, tableData, options) {
  return newTable({ room }, tableData, options);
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
  Object.assign(rotatedTable, fitTablePosition(room, rotatedTable, table.x, table.y));
  requireTablePlacement(room, [rotatedTable]);
  return rotatedTable;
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

function rowLayout(availableWidth, availableDepth, count, preferredColumnGap) {
  const { width, height } = DEFAULT_TABLE;
  const tableDepth = height + CHAIR_DEPTH;
  const maxColumns = Math.max(1, Math.floor(availableWidth / width));
  const preferredRows = Math.max(1, Math.floor((availableDepth + TABLE_GAP) / (tableDepth + TABLE_GAP)));
  const columns = Math.min(count, maxColumns, Math.max(3, Math.ceil(count / preferredRows)));
  const rows = Math.ceil(count / columns);
  const columnGap = layoutGap(availableWidth, width, columns, preferredColumnGap);
  const rowGap = layoutGap(availableDepth, tableDepth, rows, TABLE_GAP);

  return layoutGrid(count, columns, width + columnGap, tableDepth + rowGap)
    .map(({ x, y }) => layoutTable(x, y));
}

function groupLayout(availableWidth, availableDepth, tableCount) {
  const { width, height } = DEFAULT_TABLE;
  const count = Math.ceil(tableCount / 3);
  const groupWidth = 2 * (height + CHAIR_DEPTH);
  const groupDepth = width + height + CHAIR_DEPTH;
  const maxColumns = Math.max(1, Math.floor(availableWidth / groupWidth));
  const maxRows = Math.max(1, Math.floor(availableDepth / groupDepth));
  const columns = Math.min(count, maxColumns, Math.max(3, Math.ceil(count / maxRows)));
  const rows = Math.ceil(count / columns);
  const columnGap = layoutGap(availableWidth, groupWidth, columns, 45);
  const rowGap = layoutGap(availableDepth, groupDepth, rows, 60);

  return layoutGrid(count, columns, groupWidth + columnGap, groupDepth + rowGap)
    .flatMap(({ x, y }) => [
      layoutTable(x, y, 90),
      layoutTable(x + height, y, 270),
      layoutTable(x + height - width / 2, y + width)
    ]).slice(0, tableCount);
}

function eLayout(availableWidth, availableDepth, tableCount) {
  const { width, height } = DEFAULT_TABLE;
  if (tableCount <= 3) {
    return [layoutTable(0, 0, 90), layoutTable(height, 0), layoutTable(0, width, 90)].slice(0, tableCount);
  }

  const armDepth = height + CHAIR_DEPTH;
  const rows = Math.ceil(tableCount / 4);
  const middleAisle = layoutGap(availableWidth, width + armDepth, 2, 130);
  const oppositeArm = height + width + middleAisle;
  const preferredArmGap = (rows * width - height) / Math.max(1, rows - 1) - armDepth;
  const armPitch = armDepth + layoutGap(availableDepth, armDepth, rows, preferredArmGap);
  return Array.from({ length: rows }, (_, index) => {
    const remaining = tableCount - index * 4;
    const left = [layoutTable(0, index * width, 90), layoutTable(height, index * armPitch)];
    if (remaining <= 2) return left.slice(0, remaining);
    const rightSpine = layoutTable(oppositeArm + width, index * width, 270);
    if (remaining === 3) return [...left, rightSpine];
    return [...left, layoutTable(oppositeArm, index * armPitch), rightSpine];
  }).flat();
}

const layouts = {
  rows: (width, depth, count) => rowLayout(width, depth, count, 0),
  groups: groupLayout,
  exam: (width, depth, count) => rowLayout(width, depth, count, 160),
  e: eLayout
};

export function isAulaStage(room) {
  return room.widthCm === AULA_STAGE.widthCm && room.heightCm === AULA_STAGE.heightCm;
}

function createEnsembleLayout(room, layout) {
  if (!isAulaStage(room)) throw new Error("Bitte zuerst die Aulabühne auswählen.");
  const stage = { ...room, tables: [], objects: [] };
  const centerX = 570;
  const centerY = 538;
  const percussion = layout === "ensemble";
  function addAt(type, x, y, { size, rotation = 0 } = {}) {
    const defaults = ROOM_OBJECT_TYPES[type];
    const width = size ?? defaults.width;
    const height = size ?? defaults.height;
    addRoomObject(stage, {
      type, width, height, x: Math.round(x - width / 2), y: Math.round(y - height / 2), rotation
    });
  }
  addAt("pult", centerX, centerY, { rotation: 270 });
  const rows = [
    { radius: 150, stands: 5, sharedStands: [2] },
    { radius: 251, stands: 6, sharedStands: [1] },
    { radius: 365, stands: 13, sharedStands: [3, 9] }
  ];
  for (const [row, { radius, stands: mixedStands, sharedStands }] of rows.entries()) {
    const stands = layout === "ensemble-shared" ? [4, 6, 8][row] : mixedStands;
    for (let index = 0; index < stands; index++) {
      const angle = (-76 + 152 * index / (stands - 1)) * Math.PI / 180;
      const radialX = Math.sin(angle);
      const radialY = Math.cos(angle);
      const shared = layout === "ensemble-shared" || (percussion && sharedStands.includes(index));
      const standRadius = radius - 60;
      const rotation = (180 + Math.round(angle / (Math.PI / 2)) * 90) % 360;
      addAt("notenstaender", centerX + standRadius * radialX, centerY - standRadius * radialY, { size: 42, rotation });
      for (const offset of shared ? [-27, 27] : [0]) {
        addAt("sitzplatz", centerX + radius * radialX + offset * radialY,
          centerY - radius * radialY + offset * radialX);
      }
    }
  }
  if (percussion) {
    addAt("marimba", 259, 125);
    addAt("stehplatz", 259, 40);
    addAt("schlagzeug", 881, 150);
    addAt("sitzplatz", 881, 40);
    for (let index = 0; index < 7; index++) {
      const y = 204 + index * 55;
      addAt("stehplatz", 85, y, { size: 44 });
      addAt("notenstaender", 140, y, { size: 44, rotation: 90 });
    }
  }
  return stage;
}

export function createLayout(room, layout, tableCount = DEFAULT_LAYOUT_TABLE_COUNTS[layout]) {
  if (Object.hasOwn(AULA_LAYOUTS, layout)) return createEnsembleLayout(room, layout);
  const newRoom = { ...room, tables: [], objects: getRoomObjects(room).map(object => fitRoomObject(room, object)) };
  if (layout === "empty") return newRoom;
  if (!Object.hasOwn(layouts, layout)) throw new Error("Bitte eine gültige Vorlage auswählen.");
  if (!Number.isSafeInteger(tableCount) || tableCount < 1) throw new Error("Bitte eine ganze Tischanzahl ab 1 eingeben.");

  const availableWidth = room.widthCm - 2 * WALL_GAP;
  const availableDepth = room.heightCm - BOARD_SPACE - WALL_GAP;
  const { width, height, seatCount } = DEFAULT_TABLE;
  if (tableCount * width * height > availableWidth * availableDepth) {
    throw new Error(`Für ${tableCount} Tische ist der Raum zu klein.`);
  }
  const tables = layouts[layout](availableWidth, availableDepth, tableCount);
  const seats = getTableSeatPositions(width, height, seatCount);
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
  const placedTables = tables.map(({ x, y, rotation }, index) => {
    const table = {
      id: `table-${index + 1}`, width, height, rotation,
      seats: seats.map((seat, seatIndex) => ({ ...seat, id: `seat-${index * seatCount + seatIndex + 1}` }))
    };
    return { ...table, ...fitTablePosition(newRoom, table, x + offsetX, y + offsetY) };
  });
  requireTablePlacement(newRoom, placedTables);
  newRoom.tables = placedTables;
  return newRoom;
}
