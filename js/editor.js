// Team B: Das SVG zeichnet die Raumdaten. Beim Ziehen wird erst beim Loslassen gespeichert.
import {
  CHAIR_LINE_HALF_LENGTH, CHAIR_LINE_OFFSET_Y, CHAIR_LINE_WIDTH, CHAIR_RADIUS,
  DIRECTIONS, fitRoomItem, getChairBounds, getRoomAlignmentGuides, getRoomItemPlacementError,
  getRoomItemsForMovement, getRoomObjects, getRoomPlacementConflicts, getTableBounds, getTableSeatPositions,
  getTabletopBounds, isAulaStage, isStandaloneSeat, ROOM_OBJECT_TYPES, roomWithItemPositions, snapRoomItemsToGrid
} from "./rooms.js";
import { AULA_SYMBOLS } from "./aula-symbols.js";
import { formatStudentGrades } from "./student-grades.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const NAME_FONT_SIZE = 12;
const GRADE_FONT_SIZE = 10;
const NAME_LINE_HEIGHT = 1.15;
const NAME_PADDING = 4;

function svgElement(tag, attributes = {}) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, String(value));
  }
  return element;
}

function addText(parent, text, attributes) {
  const element = svgElement("text", attributes);
  element.textContent = text;
  parent.append(element);
}

export function createRoomTemplatePreview(room) {
  const preview = svgElement("svg", {
    class: "room-template-preview", width: 56, height: 40, "aria-hidden": true, focusable: false
  });
  renderRoom(preview, room, []);
  return preview;
}

export function createRoomObjectPreview(object) {
  const preview = svgElement("svg", { width: 48, height: 36, "aria-hidden": true, focusable: false });
  if (object.type === "table") renderTablePreview(preview, object);
  else renderRoomObjectPreview(preview, object);
  return preview;
}

function framePreview(svg, { left, right, top, bottom }, padding) {
  svg.classList.add("object-symbol-preview");
  svg.setAttribute("viewBox", [left - padding, top - padding, right - left + 2 * padding, bottom - top + 2 * padding].join(" "));
}

export function renderRoomObjectPreview(svg, object) {
  const preview = { ...object, x: 0, y: 0 };
  framePreview(svg, getTabletopBounds(preview), 4);
  svg.setAttribute("aria-label", `Draufsicht: ${ROOM_OBJECT_TYPES[preview.type].label}`);
  svg.replaceChildren(roomObjectGraphic(preview));
}

function itemTransform({ x, y, width, height, rotation = 0 }) {
  return `translate(${x} ${y}) rotate(${rotation}, ${width / 2}, ${height / 2})`;
}

function setRoomObjectPosition(group, object) {
  group.setAttribute("transform", itemTransform(object));
}

function aulaSymbolGraphic({ viewBox, outline, detail, mark }, width, height) {
  const symbol = svgElement("svg", {
    width, height, viewBox, preserveAspectRatio: "none", class: "aula-symbol", "aria-hidden": true
  });
  symbol.append(svgElement("path", { d: outline, class: "aula-symbol-outline" }));
  if (detail) symbol.append(svgElement("path", { d: detail, class: "aula-symbol-detail" }));
  if (mark) symbol.append(svgElement("path", { d: mark, class: "aula-symbol-mark" }));
  return symbol;
}

function roomObjectGraphic(object, labelRotation = 0) {
  const { id, type, width, height } = object;
  const group = svgElement("g", { class: "room-object" });
  if (id) group.setAttribute("data-object-id", id);
  setRoomObjectPosition(group, object);
  const { label } = ROOM_OBJECT_TYPES[type];
  if (type !== "board") {
    const title = svgElement("title");
    title.textContent = label;
    group.append(title);
  }

  const symbol = AULA_SYMBOLS[type];
  if (symbol) {
    group.append(aulaSymbolGraphic(symbol, width, height));
    return group;
  }

  if (type === "door") {
    group.append(svgElement("path", {
      d: `M 0 0 V ${height} A ${width} ${height} 0 0 0 ${width} 0`, class: "room-object-surface door-surface"
    }));
    return group;
  }

  const surface = type === "board" ? "board" : "furniture-surface";
  group.append(svgElement("rect", { width, height, rx: type === "board" ? 4 : 0, class: `room-object-surface ${surface}` }));
  if (type === "cabinet") {
    const front = height * 0.8;
    group.append(svgElement("path", {
      d: `M 0 ${front} H ${width} M ${width / 2} ${front} V ${height}`, class: "room-object-detail"
    }));
  } else if (type === "board") {
    const x = width / 2;
    const y = height / 2 + Math.min(3, height / 10);
    addText(group, label.toUpperCase(), {
      x, y, transform: `rotate(${labelRotation}, ${x}, ${y})`, class: "board-label",
      "font-size": Math.min(20, width / 3.4, height * 0.6)
    });
  }
  return group;
}

function tableOutline(table, attributes) {
  return svgElement("rect", { width: table.width, height: table.height, rx: 5, ...attributes });
}

function chairGraphic(seat) {
  const y = seat.y + CHAIR_LINE_OFFSET_Y;
  return svgElement("line", {
    x1: seat.x - CHAIR_LINE_HALF_LENGTH, x2: seat.x + CHAIR_LINE_HALF_LENGTH, y1: y, y2: y,
    "stroke-width": CHAIR_LINE_WIDTH, class: "chair"
  });
}

export function renderTablePreview(svg, { width, height, rotation, seatCount }) {
  const seats = getTableSeatPositions(width, height, seatCount);
  const table = { x: 0, y: 0, width, height, rotation, seats };
  framePreview(svg, getTableBounds(table, getChairBounds), 8);
  svg.setAttribute("aria-label", `Draufsicht des Tisches, Ausrichtung: ${DIRECTIONS[rotation]}`);
  svg.replaceChildren(tablePreviewGraphic(table));
}

function tablePreviewGraphic(table) {
  const group = svgElement("g", { transform: itemTransform(table) });
  group.append(tableOutline(table, { class: "table-top" }), ...table.seats.map(chairGraphic));
  return group;
}

function getSeatNames(students) {
  const groups = new Map();
  for (const { id, name } of students) {
    const [firstName, ...lastNameWords] = name.trim().normalize("NFC").split(/\s+/);
    const lastName = lastNameWords.join(" ").replace(/[.\s]+$/, "");
    const firstNameKey = firstName.toLocaleLowerCase("de");
    if (!groups.has(firstNameKey)) groups.set(firstNameKey, []);
    groups.get(firstNameKey).push({ id, firstName, lastName, lastNameKey: lastName.toLocaleLowerCase("de") });
  }

  const names = new Map();
  for (const group of groups.values()) {
    if (group.length === 1) {
      const [{ id, firstName }] = group;
      names.set(id, firstName);
      continue;
    }

    const counts = new Map();
    for (const { lastNameKey } of group) counts.set(lastNameKey, (counts.get(lastNameKey) ?? 0) + 1);
    const lastNameKeys = [...counts.keys()];
    const duplicateNumbers = new Map();

    for (const { id, firstName, lastName, lastNameKey } of group) {
      let prefix = "";
      for (const letter of lastName) {
        prefix += letter;
        if (/[.\s]$/.test(prefix)) continue;
        const key = prefix.toLocaleLowerCase("de");
        if (!lastNameKeys.some(other => other !== lastNameKey && other.startsWith(key))) break;
      }

      let label = prefix ? `${firstName} ${prefix}.` : firstName;
      if (counts.get(lastNameKey) > 1) {
        const number = (duplicateNumbers.get(lastNameKey) ?? 0) + 1;
        duplicateNumbers.set(lastNameKey, number);
        label += ` (${number})`;
      }
      names.set(id, label);
    }
  }
  return names;
}

function fitSeatName(name, width, height, measure) {
  const fullName = name.trim().replace(/\s+/g, " ");
  const characters = Array.from(fullName);
  const availableWidth = width - 2 * NAME_PADDING;
  const availableHeight = height - 2 * NAME_PADDING;

  function sizeFor(lines) {
    const widestLine = Math.max(...lines.map(line => measure.measureText(line).width));
    return Math.min(NAME_FONT_SIZE, NAME_FONT_SIZE * availableWidth / widestLine,
      availableHeight / (lines.length * NAME_LINE_HEIGHT));
  }

  let lines = [fullName];
  let fontSize = sizeFor(lines);

  function considerBreak(split) {
    const firstLine = characters.slice(0, split).join("").trimEnd();
    const secondLine = characters.slice(split).join("").trimStart();
    const candidate = [firstLine, secondLine];
    const candidateSize = sizeFor(candidate);
    if (candidateSize > fontSize) {
      lines = candidate;
      fontSize = candidateSize;
    }
  }

  for (let split = 1; split < characters.length && fontSize < NAME_FONT_SIZE; split++) {
    if (characters[split] === " " || /[-\u2010]/.test(characters[split - 1])) considerBreak(split);
  }

  return { lines, fontSize };
}

function addSeatLabels(group, table, seatIndex, name, gradeLines, measure, labelRotation) {
  const seatWidth = table.width / table.seats.length;
  const centerX = (seatIndex + 0.5) * seatWidth;
  const centerY = table.height / 2;
  const quarterTurn = table.rotation % 180 !== 0;
  const width = quarterTurn ? table.height : seatWidth;
  const height = quarterTurn ? seatWidth : table.height;
  const gradeFontSize = gradeLines.length ? Math.min(
    GRADE_FONT_SIZE,
    (height - 2 * NAME_PADDING) / (2 * gradeLines.length * NAME_LINE_HEIGHT),
    ...gradeLines.map(line => NAME_FONT_SIZE * (width - 2 * NAME_PADDING) / measure.measureText(line).width)
  ) : 0;
  const gradeHeight = gradeFontSize * NAME_LINE_HEIGHT * gradeLines.length;
  const { lines, fontSize } = fitSeatName(name, width, height - gradeHeight, measure);
  const transform = `rotate(${labelRotation - table.rotation}, ${centerX}, ${centerY})`;
  let top = centerY - (lines.length * fontSize * NAME_LINE_HEIGHT + gradeHeight) / 2;
  for (const [labels, size, className] of [
    [lines, fontSize, "table-label"], [gradeLines, gradeFontSize, "table-label table-grade"]
  ]) {
    const lineHeight = size * NAME_LINE_HEIGHT;
    for (const label of labels) {
      addText(group, label, {
        x: centerX, y: top + lineHeight / 2, transform,
        class: className, "font-size": size, "aria-hidden": true
      });
      top += lineHeight;
    }
  }
}

function drawRulers(svg, { widthCm, heightCm }) {
  const layer = svgElement("g", { class: "room-rulers", "aria-hidden": true });
  const meters = new Intl.NumberFormat("de-DE");
  function drawScale(length, horizontal) {
    const step = length <= 1600 ? 100 : length <= 3000 ? 200 : 500;
    const x = delta => horizontal ? delta : -9;
    const y = delta => horizontal ? heightCm + 9 : heightCm - delta;
    layer.append(svgElement("line", { x1: x(0), y1: y(0), x2: x(length), y2: y(length) }));
    for (let distance = 0; distance <= length; distance += step / 2) {
      const major = distance % step === 0;
      const tick = major ? 8 : 4;
      layer.append(svgElement("line", {
        x1: x(distance), y1: y(distance),
        x2: x(distance) - (horizontal ? 0 : tick), y2: y(distance) + (horizontal ? tick : 0)
      }));
      if (major) addText(layer, `${meters.format(distance / 100)} m`, {
        x: x(distance) - (horizontal ? 0 : 12), y: y(distance) + (horizontal ? 19 : 0),
        "text-anchor": horizontal ? "middle" : "end"
      });
    }
  }
  drawScale(widthCm, true);
  drawScale(heightCm, false);
  svg.append(layer);
}

export function renderRoom(svg, room, students, assignments = {}, selection = {}, {
  labelRotation = 0, includeGrades = false, placementConflicts, showRulers = false
} = {}) {
  const selectedTables = new Set(selection.tableIds);
  const selectedObjects = new Set(selection.objectIds);
  const selectedGroups = new Map();
  let selectedSeatTable;
  svg.replaceChildren();
  svg.setAttribute("viewBox", showRulers
    ? `-56 -10 ${room.widthCm + 80} ${room.heightCm + 50}`
    : `0 0 ${room.widthCm} ${room.heightCm}`);
  const studentsById = new Map(students.map(student => [student.id, student]));
  const seatNames = getSeatNames(students);
  const measure = document.createElement("canvas").getContext("2d");
  measure.font = `bold ${NAME_FONT_SIZE}px ${getComputedStyle(svg).fontFamily}`;

  svg.append(svgElement("rect", {
    x: 3, y: 3, width: room.widthCm - 6, height: room.heightCm - 6, rx: 10, class: "room-border"
  }));
  if (isAulaStage(room)) {
    addText(svg, "Publikum", {
      x: room.widthCm / 2, y: room.heightCm - 23, class: "table-label", "font-size": 14
    });
  }

  room.tables.forEach((table, tableIndex) => {
    const tableSelected = selectedTables.has(table.id);
    const group = svgElement("g", {
      transform: itemTransform(table),
      "data-table-id": table.id,
      class: tableSelected ? "table selected" : "table"
    });
    group.classList.toggle("placement-conflict", placementConflicts?.tableIds.has(table.id) ?? false);
    group.append(svgElement("rect", {
      x: 0, y: 0, width: table.width, height: table.height, rx: 5, class: "table-top"
    }));

    const seatWidth = table.width / table.seats.length;
    let selectedChair;
    table.seats.forEach((seat, seatIndex) => {
      const studentId = assignments[seat.id];
      const student = studentsById.get(studentId);
      const seatName = seatNames.get(studentId);
      if (seatName) {
        const grades = includeGrades ? formatStudentGrades(student) : "";
        addSeatLabels(group, table, seatIndex, seatName, grades ? [grades] : [], measure, labelRotation);
      }
      const fixed = selection.fixedSeats?.includes(seat.id);
      const selected = selection.seatId === seat.id;
      const label = `Tisch ${tableIndex + 1}, Platz ${seatIndex + 1} · ${student?.name ?? "frei"}${fixed ? " (fixiert)" : ""}`;
      const chair = svgElement("g", {
        "data-seat-id": seat.id,
        class: `seat${fixed ? " fixed" : ""}${selected ? " selected" : ""}`
      });

      const title = svgElement("title");
      title.textContent = label;
      const hitTop = Math.min(seat.y - CHAIR_RADIUS, table.height);
      chair.append(title, svgElement("rect", {
        x: seatIndex * seatWidth, y: 0, width: seatWidth, height: table.height, fill: "transparent"
      }), svgElement("rect", {
        x: seat.x - CHAIR_RADIUS, y: hitTop,
        width: 2 * CHAIR_RADIUS, height: seat.y + CHAIR_RADIUS - hitTop, fill: "transparent"
      }), chairGraphic(seat));
      if (selected) selectedChair = chair;
      else group.append(chair);
    });
    if (selectedChair) {
      group.append(selectedChair);
      selectedSeatTable = group;
    }

    if (tableSelected) selectedGroups.set(table.id, group);
    else svg.append(group);
  });

  for (const id of selectedTables) {
    const group = selectedGroups.get(id);
    if (group && group !== selectedSeatTable) svg.append(group);
  }
  if (selectedSeatTable) svg.append(selectedSeatTable);

  // Raumobjekte bleiben vor den unsichtbaren Klickflächen der Sitzplätze.
  const selectedObjectGroups = [];
  for (const object of getRoomObjects(room)) {
    const group = roomObjectGraphic(object, labelRotation);
    if (isStandaloneSeat(object)) {
      const studentId = assignments[object.id];
      const student = studentsById.get(studentId);
      const fixed = selection.fixedSeats?.includes(object.id);
      group.querySelector("title").textContent = `${ROOM_OBJECT_TYPES[object.type].label} · ${student?.name ?? "frei"}${fixed ? " (fixiert)" : ""}`;
      group.classList.toggle("fixed", Boolean(fixed));
      if (student) {
        group.classList.add("occupied");
        const grades = includeGrades ? formatStudentGrades(student) : "";
        addSeatLabels(group, { ...object, seats: [object] }, 0, seatNames.get(studentId), grades ? [grades] : [],
          measure, labelRotation);
      }
    }
    group.classList.toggle("placement-conflict", placementConflicts?.objectIds.has(object.id) ?? false);
    if (selectedObjects.has(object.id)) {
      group.classList.add("selected");
      selectedObjectGroups.push(group);
    } else {
      svg.append(group);
    }
  }
  svg.append(...selectedObjectGroups);
  if (showRulers) drawRulers(svg, room);
}

export function connectRoomEditor(svg, {
  getRoom, selectItem, selectArea, selectSeat, rotateSelection,
  getObjectToPlace, placeObject, moveItems, showPlacementError
}) {
  // Beim Ziehen bleibt der Abstand zwischen Zeiger und Objektposition erhalten.
  const selectedItemSelector = ".table.selected, .room-object.selected";
  let itemsMoving;
  let objectPreview;
  const alignmentGuides = svgElement("g", { class: "room-alignment-guides screen-only", "aria-hidden": true });
  const guideMeters = new Intl.NumberFormat("de-DE");
  let areaSelecting;
  let lastWheelTime = -Infinity;

  function roomPoint(event) {  //transformiert Bildschirmkoordinaten in Koordinaten auf dem SVG
    const point = new DOMPoint(event.clientX, event.clientY); 
    return point.matrixTransform(svg.getScreenCTM().inverse());
  }

  function isInRoom(event) {   //überprüft ob 
    const { x, y } = roomPoint(event);
    const { widthCm, heightCm } = getRoom();
    return x >= 0 && y >= 0 && x <= widthCm && y <= heightCm;
  }

  function selectionBounds(start, end) {
    return {
      left: Math.min(start.x, end.x), right: Math.max(start.x, end.x),
      top: Math.min(start.y, end.y), bottom: Math.max(start.y, end.y)
    };
  }

  // Ein kleiner Abstand unterscheidet einen Klick vom Ziehen.
  function hasDragged(event, start) {
    return Math.hypot(event.clientX - start.clientX, event.clientY - start.clientY) >= 4;
  }

  function getObjectPlacement(event, object) {
    const { x, y } = roomPoint(event);
    const room = getRoom();
    const positioned = fitRoomItem(room, { ...object, x: x - object.width / 2, y: y - object.height / 2 });
    return snapRoomItemsToGrid(room, [positioned])[0];
  }

  function showAlignmentGuides(room, items) {
    alignmentGuides.replaceChildren();
    for (const { axis, value, centimeters, aligned } of getRoomAlignmentGuides(room, items)) {
      const vertical = axis === "x";
      alignmentGuides.append(svgElement("line", {
        x1: vertical ? value : -9,
        x2: vertical ? value : room.widthCm,
        y1: vertical ? 0 : value,
        y2: vertical ? room.heightCm + 9 : value,
        class: aligned ? "aligned" : ""
      }));
      addText(alignmentGuides, `${guideMeters.format(centimeters / 100)} m`, {
        x: vertical ? Math.max(20, Math.min(value, room.widthCm - 20)) : room.widthCm - 8,
        y: vertical ? 15 : Math.max(15, value - 8),
        "text-anchor": vertical ? "middle" : "end"
      });
    }
    if (!alignmentGuides.isConnected) svg.append(alignmentGuides);
  }

  function previewNewObject(event, object) {
    const positioned = getObjectPlacement(event, object);
    if (!objectPreview?.isConnected) {
      objectPreview = positioned.type === "table" ? tablePreviewGraphic(positioned) : roomObjectGraphic(positioned);
      objectPreview.classList.add("room-object-preview", "screen-only");
      objectPreview.setAttribute("aria-hidden", "true");
      svg.append(objectPreview);
    }
    setRoomObjectPosition(objectPreview, positioned);
    const room = getRoom();
    showAlignmentGuides(room, [positioned]);
    const error = getRoomItemPlacementError(room, positioned);
    objectPreview.classList.toggle("placement-conflict", Boolean(error));
    if (error) showPlacementError(error);
    else showPlacementError();
  }

  function previewItemMovement(event, drag) {
    const { x, y } = roomPoint(event);
    const room = getRoom();
    if (!drag.positioned) svg.append(...drag.entries.map(entry => entry.group));
    drag.positioned = getRoomItemsForMovement(room, drag.items, x - drag.origin.x, y - drag.origin.y);

    if (drag.positioned.length === 1) {
      const [item] = drag.positioned;
      drag.error = getRoomItemPlacementError(room, item);
      drag.group.classList.toggle("placement-conflict", Boolean(drag.error));
    } else {
      const conflicts = getRoomPlacementConflicts(roomWithItemPositions(room, drag.positioned));
      drag.error = conflicts.message;
      for (const { group, item } of drag.entries) {
        const ids = item.type === "table" ? conflicts.tableIds : conflicts.objectIds;
        group.classList.toggle("placement-conflict", ids.has(item.id));
      }
    }

    for (const [index, { group }] of drag.entries.entries()) {
      setRoomObjectPosition(group, drag.positioned[index]);
    }
    showAlignmentGuides(room, drag.positioned);
    showPlacementError(drag.error);
    svg.classList.add("dragging");
  }

  svg.addEventListener("pointerdown", event => {
    if (itemsMoving || areaSelecting || getObjectToPlace() || !event.isPrimary || event.button !== 0 || !isInRoom(event)) return;
    const start = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY };
    const group = event.target.closest("[data-table-id], [data-object-id]");
    if (!group) {
      svg.setPointerCapture(event.pointerId);
      event.preventDefault();
      areaSelecting = { ...start, origin: roomPoint(event) };
      return;
    }

    const groups = group.classList.contains("selected") ? [...svg.querySelectorAll(selectedItemSelector)] : [group];
    const seatId = event.target.closest("[data-seat-id]")?.dataset.seatId;

    const room = getRoom();
    const tables = new Map(room.tables.map(table => [table.id, table]));
    const objects = new Map(getRoomObjects(room).map(object => [object.id, object]));
    const entries = groups.map(group => {
      const { tableId, objectId } = group.dataset;
      const item = tableId ? { ...tables.get(tableId), type: "table" } : objects.get(objectId);
      return { group, item, nextSibling: group.nextSibling, wasInvalid: group.classList.contains("placement-conflict") };
    });
    svg.setPointerCapture(event.pointerId);
    itemsMoving = {
      ...start, group, seatId, entries, origin: roomPoint(event),
      items: entries.map(entry => entry.item),
      item: entries.find(entry => entry.group === group).item
    };
  });

  svg.addEventListener("pointermove", event => {
    const object = getObjectToPlace();
    if (object && event.isPrimary) {
      if (isInRoom(event)) previewNewObject(event, object);
      else clearObjectPreview();
      return;
    }
    if (itemsMoving?.pointerId === event.pointerId) {
      if (itemsMoving.group.isConnected && (itemsMoving.positioned || hasDragged(event, itemsMoving))) {
        previewItemMovement(event, itemsMoving);
      }
      return;
    }
    if (areaSelecting?.pointerId === event.pointerId) {
      if (!areaSelecting.rectangle && !hasDragged(event, areaSelecting)) return;
      if (!areaSelecting.rectangle?.isConnected) {
        areaSelecting.rectangle = svgElement("rect", {
          class: "room-selection-box screen-only", "aria-hidden": true
        });
        svg.append(areaSelecting.rectangle);
      }
      const { left, right, top, bottom } = selectionBounds(areaSelecting.origin, roomPoint(event));
      areaSelecting.rectangle.setAttribute("x", left);
      areaSelecting.rectangle.setAttribute("y", top);
      areaSelecting.rectangle.setAttribute("width", right - left);
      areaSelecting.rectangle.setAttribute("height", bottom - top);
    }
  });

  svg.addEventListener("pointerup", event => {
    if (itemsMoving?.pointerId === event.pointerId) {
      const drag = itemsMoving;
      if (drag.group.isConnected && (drag.positioned || hasDragged(event, drag))) previewItemMovement(event, drag);
      itemsMoving = null;
      alignmentGuides.remove();
      svg.classList.remove("dragging");
      if (!drag.group.isConnected) return;
      if (drag.positioned) moveItems(drag.positioned, drag.error);
      else if (drag.seatId && !event.shiftKey) selectSeat(drag.seatId);
      else selectItem(drag.item, event.shiftKey);
      return;
    }
    if (areaSelecting?.pointerId === event.pointerId) {
      const { origin, rectangle } = areaSelecting;
      const dragged = rectangle || hasDragged(event, areaSelecting);
      areaSelecting = null;
      rectangle?.remove();
      if (!dragged) {
        if (!event.shiftKey) selectArea([], [], false);
        return;
      }

      const area = selectionBounds(origin, roomPoint(event));
      const room = getRoom();
      const idsInArea = items => items.filter(item => {
        const { left, right, top, bottom } = getTabletopBounds(item);
        return left <= area.right && right >= area.left && top <= area.bottom && bottom >= area.top;
      }).map(item => item.id);
      selectArea(idsInArea(room.tables), idsInArea(getRoomObjects(room)), event.shiftKey);
    }
  });

  function cancelDrag(event) {
    if (itemsMoving?.pointerId === event.pointerId) {
      const drag = itemsMoving;
      if (drag.positioned) {
        for (const { group, item, nextSibling, wasInvalid } of [...drag.entries].reverse()) {
          if (group.parentNode !== svg) continue;
          setRoomObjectPosition(group, item);
          group.classList.toggle("placement-conflict", wasInvalid);
          svg.insertBefore(group, nextSibling?.parentNode === svg ? nextSibling : null);
        }
      }
      itemsMoving = null;
      alignmentGuides.remove();
      svg.classList.remove("dragging");
      showPlacementError();
      return;
    }
    if (areaSelecting?.pointerId === event.pointerId) {
      areaSelecting.rectangle?.remove();
      areaSelecting = null;
    }
  }
  svg.addEventListener("pointercancel", cancelDrag);
  svg.addEventListener("lostpointercapture", cancelDrag);

  // Das Mausrad dreht das ausgewählte Objekt in 90°-Schritten.
  svg.addEventListener("wheel", event => {
    if (itemsMoving || areaSelecting || getObjectToPlace() || event.ctrlKey || event.deltaY === 0) return;
    if (!event.target.closest(selectedItemSelector) || svg.querySelectorAll(selectedItemSelector).length !== 1) return;

    event.preventDefault();
    const now = performance.now();
    if (now - lastWheelTime < 250) return;
    lastWheelTime = now;
    rotateSelection(event.deltaY > 0 ? 90 : -90);
  }, { passive: false });

  svg.addEventListener("click", event => {
    if (!isInRoom(event)) return;
    const object = getObjectToPlace();
    if (object) {
      alignmentGuides.remove();
      placeObject(getObjectPlacement(event, object));
    }
  });
  svg.addEventListener("pointerleave", () => {
    if (!getObjectToPlace()) return;
    clearObjectPreview();
  });

  function clearObjectPreview() {
    objectPreview?.remove();
    alignmentGuides.remove();
    showPlacementError();
  }
}
