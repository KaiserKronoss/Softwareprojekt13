// Team B: Das SVG zeichnet die Raumdaten. Beim Ziehen wird erst beim Loslassen gespeichert.
import {
  CHAIR_RADIUS, DIRECTIONS, fitRoomItem, getChairBounds, getRoomItemPlacementError, getRoomObjects,
  getTableBounds, getTableSeatPositions, getTabletopBounds, ROOM_OBJECT_TYPES,
  snapTablePosition
} from "./rooms.js";
import { AULA_SYMBOLS } from "./aula-symbols.js";
import { STUDENT_GRADE_FIELDS } from "./students.js";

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
    group.append(svgElement("rect", { width, height, class: "aula-object-hit-area" }),
      aulaSymbolGraphic(symbol, width, height));
    return group;
  }

  const surface = { board: "board", door: "door-surface" }[type] ?? "furniture-surface";
  group.append(svgElement("rect", { width, height, rx: type === "board" ? 4 : 0, class: `room-object-surface ${surface}` }));
  if (type === "door") {
    group.append(svgElement("path", {
      d: `M 0 0 V ${height} A ${width} ${height} 0 0 0 ${width} 0`, class: "door-outline"
    }));
  } else if (type === "cabinet") {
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

function chairGraphic(table, seat) {
  const { left, right, top, bottom } = getChairBounds(table, seat);
  return svgElement("rect", { x: left, y: top, width: right - left, height: bottom - top, class: "chair" });
}

export function renderTablePreview(svg, { width, height, rotation, seatCount }) {
  const seats = getTableSeatPositions(width, height, seatCount);
  const table = { x: 0, y: 0, width, height, rotation, seats };
  framePreview(svg, getTableBounds(table, seat => getChairBounds(table, seat)), 8);
  svg.setAttribute("aria-label", `Draufsicht des Tisches, Ausrichtung: ${DIRECTIONS[rotation]}`);
  svg.replaceChildren(tablePreviewGraphic(table));
}

function tablePreviewGraphic(table) {
  const group = svgElement("g", { transform: itemTransform(table) });
  group.append(tableOutline(table, { class: "table-top" }), ...table.seats.map(seat => chairGraphic(table, seat)));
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

export function renderRoom(svg, room, students, assignments = {}, selection = {}, {
  labelRotation = 0, includeGrades = false, placementConflicts
} = {}) {
  const selectedTables = new Set(selection.tableIds);
  const selectedGroups = new Map();
  let selectedSeatTable;
  svg.replaceChildren();
  svg.setAttribute("viewBox", `0 0 ${room.widthCm} ${room.heightCm}`);
  const studentsById = new Map(students.map(student => [student.id, student]));
  const gradeFields = includeGrades ? Object.entries(STUDENT_GRADE_FIELDS) : [];
  const seatNames = getSeatNames(students);
  const measure = document.createElement("canvas").getContext("2d");
  measure.font = `bold ${NAME_FONT_SIZE}px ${getComputedStyle(svg).fontFamily}`;

  svg.append(svgElement("rect", {
    x: 3, y: 3, width: room.widthCm - 6, height: room.heightCm - 6, rx: 10, class: "room-border"
  }));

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

    let selectedChair;
    table.seats.forEach((seat, seatIndex) => {
      const studentId = assignments[seat.id];
      const student = studentsById.get(studentId);
      const seatName = seatNames.get(studentId);
      if (seatName) {
        const gradeLines = gradeFields.filter(([field]) => student[field] !== undefined)
          .map(([field, label]) => `${label} ${student[field]}`);
        addSeatLabels(group, table, seatIndex, seatName, gradeLines, measure, labelRotation);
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
      const hitTop = Math.min(seat.y - CHAIR_RADIUS, table.height / 2);
      chair.append(title, svgElement("rect", {
        x: seat.x - CHAIR_RADIUS, y: hitTop,
        width: 2 * CHAIR_RADIUS, height: seat.y + CHAIR_RADIUS - hitTop, fill: "transparent"
      }), chairGraphic(table, seat));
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
  let selectedObject;
  for (const object of getRoomObjects(room)) {
    const group = roomObjectGraphic(object, labelRotation);
    group.classList.toggle("placement-conflict", placementConflicts?.objectIds.has(object.id) ?? false);
    if (object.id === selection.objectId) {
      group.classList.add("selected");
      selectedObject = group;
    } else {
      svg.append(group);
    }
  }
  for (const id of selectedTables) {
    const group = selectedGroups.get(id);
    if (group && group !== selectedSeatTable) svg.append(group);
  }
  if (selectedSeatTable) svg.append(selectedSeatTable);
  if (selectedObject) svg.append(selectedObject);
}

export function connectRoomEditor(svg, {
  getRoom, selectTable, selectTableArea, selectSeat, rotateSelection,
  getObjectToPlace, placeObject, selectRoomObject, moveObject, showPlacementError
}) {
  // Beim Ziehen bleibt der Abstand zwischen Zeiger und Objektposition erhalten.
  let objectMoving;
  let objectPreview;
  let areaSelecting;
  let lastWheelTime = -Infinity;

  function roomPoint(event) {
    const point = new DOMPoint(event.clientX, event.clientY);
    return point.matrixTransform(svg.getScreenCTM().inverse());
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
    return fitRoomItem(getRoom(), { ...object, x: x - object.width / 2, y: y - object.height / 2 });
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
    const error = getRoomItemPlacementError(getRoom(), positioned);
    objectPreview.classList.toggle("placement-conflict", Boolean(error));
    if (error) showPlacementError(error);
    else showPlacementError();
  }

  function previewObjectMovement(event, drag) {
    const { x, y } = roomPoint(event);
    const room = getRoom();
    const draft = { ...drag.object, x: x - drag.xDiff, y: y - drag.yDiff };
    const object = draft.type === "table" ? snapTablePosition(room, draft) : fitRoomItem(room, draft);
    if (!drag.positioned) svg.append(drag.group);
    drag.positioned = object;
    drag.error = getRoomItemPlacementError(room, object);
    setRoomObjectPosition(drag.group, object);
    drag.group.classList.toggle("placement-conflict", Boolean(drag.error));
    showPlacementError(drag.error);
    svg.classList.add("dragging");
  }

  svg.addEventListener("pointerdown", event => {
    if (objectMoving || areaSelecting || getObjectToPlace() || !event.isPrimary || event.button !== 0) return;
    if (event.target.closest("[data-seat-id]")) return;
    const start = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY };
    const group = event.target.closest("[data-table-id], [data-object-id]");
    svg.setPointerCapture(event.pointerId);
    if (!group) {
      event.preventDefault();
      areaSelecting = { ...start, origin: roomPoint(event) };
      return;
    }

    const room = getRoom();
    const { tableId, objectId } = group.dataset;
    const object = tableId
      ? { ...room.tables.find(table => table.id === tableId), type: "table" }
      : getRoomObjects(room).find(item => item.id === objectId);
    const origin = roomPoint(event);
    objectMoving = {
      ...start, group, object, xDiff: origin.x - object.x, yDiff: origin.y - object.y,
      nextSibling: group.nextSibling, wasInvalid: group.classList.contains("placement-conflict")
    };
  });

  svg.addEventListener("pointermove", event => {
    const object = getObjectToPlace();
    if (object && event.isPrimary) {
      previewNewObject(event, object);
      return;
    }
    if (objectMoving?.pointerId === event.pointerId) {
      if (objectMoving.group.isConnected && (objectMoving.positioned || hasDragged(event, objectMoving))) {
        previewObjectMovement(event, objectMoving);
      }
      return;
    }
    if (areaSelecting?.pointerId === event.pointerId) {
      if (!areaSelecting.rectangle && !hasDragged(event, areaSelecting)) return;
      if (!areaSelecting.rectangle?.isConnected) {
        areaSelecting.rectangle = svgElement("rect", {
          class: "table-selection-box screen-only", "aria-hidden": true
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
    if (objectMoving?.pointerId === event.pointerId) {
      const drag = objectMoving;
      if (drag.group.isConnected && (drag.positioned || hasDragged(event, drag))) previewObjectMovement(event, drag);
      objectMoving = null;
      svg.classList.remove("dragging");
      if (!drag.group.isConnected) return;
      if (drag.positioned) moveObject(drag.positioned, drag.error);
      else if (drag.object.type === "table") selectTable(drag.object.id, event.shiftKey);
      else selectRoomObject(drag.object.id);
      return;
    }
    if (areaSelecting?.pointerId === event.pointerId) {
      const { origin, rectangle } = areaSelecting;
      const dragged = rectangle || hasDragged(event, areaSelecting);
      areaSelecting = null;
      rectangle?.remove();
      if (!dragged) {
        if (!event.shiftKey) selectTable("");
        return;
      }

      const area = selectionBounds(origin, roomPoint(event));
      const ids = getRoom().tables.filter(table => {
        const bounds = getTabletopBounds(table);
        return bounds.left <= area.right && bounds.right >= area.left
          && bounds.top <= area.bottom && bounds.bottom >= area.top;
      }).map(table => table.id);
      selectTableArea(ids, event.shiftKey);
    }
  });

  function cancelDrag(event) {
    if (objectMoving?.pointerId === event.pointerId) {
      const drag = objectMoving;
      if (drag.positioned && drag.group.parentNode === svg) {
        setRoomObjectPosition(drag.group, drag.object);
        drag.group.classList.toggle("placement-conflict", drag.wasInvalid);
        const nextSibling = drag.nextSibling?.parentNode === svg ? drag.nextSibling : null;
        svg.insertBefore(drag.group, nextSibling);
      }
      objectMoving = null;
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
    if (objectMoving || areaSelecting || getObjectToPlace() || event.ctrlKey || event.deltaY === 0) return;
    const selected = ".table.selected, .room-object.selected";
    if (!event.target.closest(selected) || svg.querySelectorAll(selected).length !== 1) return;

    event.preventDefault();
    const now = performance.now();
    if (now - lastWheelTime < 250) return;
    lastWheelTime = now;
    rotateSelection(event.deltaY > 0 ? 90 : -90);
  }, { passive: false });

  svg.addEventListener("click", event => {
    const object = getObjectToPlace();
    if (object) {
      placeObject(getObjectPlacement(event, object));
      return;
    }
    const seat = event.target.closest("[data-seat-id]");
    if (seat) selectSeat(seat.dataset.seatId);
  });
  svg.addEventListener("pointerleave", () => {
    if (!getObjectToPlace()) return;
    objectPreview?.remove();
    showPlacementError();
  });
}
