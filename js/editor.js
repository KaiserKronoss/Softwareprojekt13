// Team B: Das SVG zeichnet die Raumdaten. Beim Ziehen wird erst beim Loslassen gespeichert.
import {
  aulaObjectImage, CHAIR_RADIUS, fitRoomObject, getRoomObjectPlacementError, getRoomObjects, getRoomPlacementConflicts,
  getTabletopBounds, ROOM_OBJECT_TYPES, snapTableMovement
} from "./rooms.js";
import { STUDENT_GRADE_FIELDS } from "./students.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const CHAIR_HALF_LENGTH = 16;
const CHAIR_LINE_OFFSET_Y = -18;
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

function itemTransform({ x, y, width, height, rotation = 0 }) {
  return `translate(${x} ${y}) rotate(${rotation}, ${width / 2}, ${height / 2})`;
}

function setRoomObjectPosition(group, object) {
  group.setAttribute("transform", itemTransform(object));
}

function roomObjectGraphic(object, labelRotation = 0) {
  const { id, type, width, height } = object;
  const group = svgElement("g", { class: "room-object" });
  if (id) group.setAttribute("data-object-id", id);
  setRoomObjectPosition(group, object);
  const { label } = ROOM_OBJECT_TYPES[type];
  const surface = type === "board" ? "board" : "aula-object-surface";
  group.append(svgElement("rect", { width, height, rx: 4, class: `room-object-surface ${surface}` }));
  if (type !== "board") {
    const title = svgElement("title");
    title.textContent = label;
    const inset = Math.min(width, height) * 0.08;
    group.prepend(title);
    group.append(svgElement("image", {
      href: aulaObjectImage(type), x: inset, y: inset, width: width - 2 * inset, height: height - 2 * inset,
      class: "aula-object-image", "aria-hidden": true
    }));
    return group;
  }

  const x = width / 2;
  const y = height / 2 + Math.min(3, height / 10);
  addText(group, label.toUpperCase(), {
    x, y, transform: `rotate(${labelRotation}, ${x}, ${y})`, class: "board-label",
    "font-size": Math.min(20, width / 3.4, height * 0.6)
  });
  return group;
}

function tableOutline(table, attributes) {
  return svgElement("rect", { width: table.width, height: table.height, rx: 5, ...attributes });
}

function invalidTableOutline(tables) {
  const outline = svgElement("g", { class: "invalid-table-preview screen-only", "aria-hidden": true });
  for (const table of tables) {
    outline.append(tableOutline(table, { transform: itemTransform(table) }));
  }
  return outline;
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

export function renderRoom(svg, room, students, assignments = {}, selection = {}, { labelRotation = 0, includeGrades = false } = {}) {
  const selectedTables = new Set(selection.tableIds);
  const selectedGroups = new Map();
  let selectedSeatTable;
  const { tableIds: invalidTables, objectIds: invalidObjects } = getRoomPlacementConflicts(room);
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
    const hasPlacementConflict = invalidTables.has(table.id);
    const group = svgElement("g", {
      transform: itemTransform(table),
      "data-table-id": table.id,
      class: tableSelected ? "table selected" : "table"
    });
    group.classList.toggle("placement-conflict", hasPlacementConflict);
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
        transform: `translate(${seat.x} ${seat.y})`,
        "data-seat-id": seat.id,
        class: `seat${fixed ? " fixed" : ""}${selected ? " selected" : ""}`
      });

      const title = svgElement("title");
      title.textContent = label;
      const hitTop = Math.min(-CHAIR_RADIUS, table.height / 2 - seat.y);
      chair.append(title, svgElement("rect", {
        x: -CHAIR_RADIUS, y: hitTop,
        width: 2 * CHAIR_RADIUS, height: CHAIR_RADIUS - hitTop, fill: "transparent"
      }), svgElement("line", {
        x1: -CHAIR_HALF_LENGTH, y1: CHAIR_LINE_OFFSET_Y,
        x2: CHAIR_HALF_LENGTH, y2: CHAIR_LINE_OFFSET_Y, class: "chair"
      }));
      if (selected) selectedChair = chair;
      else group.append(chair);
    });
    if (hasPlacementConflict) {
      group.append(tableOutline(table, {
        class: "invalid-table-preview placed-invalid-tables screen-only", "aria-hidden": true
      }));
    }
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
    group.classList.toggle("placement-conflict", invalidObjects.has(object.id));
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
  getRoom, selectTable, selectTableArea, selectSeat, moveTables, rotateSelection, showMoveError,
  getObjectToPlace, placeRoomObject, selectRoomObject, moveRoomObject
}) {
  // Beim Ziehen bleibt der beim Antippen erfasste Abstand zur Tischecke erhalten.
  let tableMoving;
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
    return fitRoomObject(getRoom(), { ...object, x: x - object.width / 2, y: y - object.height / 2 });
  }

  function previewNewObject(event, object) {
    const positioned = getObjectPlacement(event, object);
    if (!objectPreview?.isConnected) {
      objectPreview = roomObjectGraphic(positioned);
      objectPreview.classList.add("room-object-preview", "screen-only");
      objectPreview.setAttribute("aria-hidden", "true");
      svg.append(objectPreview);
    }
    setRoomObjectPosition(objectPreview, positioned);
    const error = getRoomObjectPlacementError(getRoom(), positioned);
    objectPreview.classList.toggle("placement-conflict", Boolean(error));
    showMoveError(error);
  }

  function previewObjectMovement(event, drag) {
    const { x, y } = roomPoint(event);
    const object = fitRoomObject(getRoom(), { ...drag.object, x: x - drag.xDiff, y: y - drag.yDiff });
    if (!drag.positioned) svg.append(drag.group);
    drag.positioned = object;
    drag.error = getRoomObjectPlacementError(getRoom(), object);
    setRoomObjectPosition(drag.group, object);
    drag.group.classList.toggle("placement-conflict", Boolean(drag.error));
    showMoveError(drag.error);
    svg.classList.add("dragging");
  }

  function drawInvalidPlacement(drag) {
    if (!drag.error) {
      drag.outline?.remove();
      return;
    }
    if (!drag.outline) {
      drag.outline = invalidTableOutline(drag.items.map(item => item.table));
    }
    for (const [index, { group }] of drag.items.entries()) {
      drag.outline.children[index].setAttribute("transform", group.getAttribute("transform"));
    }
    if (!drag.outline.isConnected) svg.append(drag.outline);
  }

  function previewMovement(event, drag) {
    const { table, items } = drag;
    const { x, y } = roomPoint(event);
    const dx = Math.round(x - drag.xDiff) - table.x;
    const dy = Math.round(y - drag.yDiff) - table.y;
    const movement = snapTableMovement(getRoom(), items.map(item => item.table), dx, dy);
    if (!drag.positions) {
      const groups = items.map(item => item.group).filter(group => group !== drag.group);
      svg.append(...groups, drag.group);
    }
    drag.positions = items.map(({ group, table }) => {
      const position = { id: table.id, x: table.x + movement.x, y: table.y + movement.y };
      group.setAttribute("transform", itemTransform({ ...table, ...position }));
      group.classList.toggle("invalid-drag-position", Boolean(movement.error));
      return position;
    });
    if (movement.error !== drag.error) {
      drag.error = movement.error;
      showMoveError(drag.error);
    }
    drawInvalidPlacement(drag);
    svg.classList.add("dragging");
  }

  function restoreMovement(drag) {
    for (const { group, table, nextSibling } of [...drag.items].reverse()) {
      group.setAttribute("transform", itemTransform(table));
      group.classList.remove("invalid-drag-position");
      if (drag.positions && group.parentNode === svg) svg.insertBefore(group, nextSibling);
    }
    drag.outline?.remove();
  }

  svg.addEventListener("pointerdown", event => {
    if (tableMoving || objectMoving || areaSelecting || getObjectToPlace() || !event.isPrimary || event.button !== 0) return;
    showMoveError("");
    if (event.target.closest("[data-seat-id]")) return;
    const start = { pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY };
    const group = event.target.closest("[data-table-id]");
    const objectGroup = event.target.closest("[data-object-id]");
    const origin = roomPoint(event);
    svg.setPointerCapture(event.pointerId);
    if (objectGroup) {
      const object = getRoomObjects(getRoom()).find(item => item.id === objectGroup.dataset.objectId);
      objectMoving = {
        ...start, group: objectGroup, object, xDiff: origin.x - object.x, yDiff: origin.y - object.y,
        nextSibling: objectGroup.nextSibling, wasInvalid: objectGroup.classList.contains("placement-conflict")
      };
      return;
    }
    if (!group) {
      event.preventDefault();
      areaSelecting = { ...start, origin };
      return;
    }

    const tablesById = new Map(getRoom().tables.map(table => [table.id, table]));
    const table = tablesById.get(group.dataset.tableId);
    const groups = group.classList.contains("selected") ? [...svg.querySelectorAll(".table.selected")] : [group];
    tableMoving = {
      ...start,
      table,
      xDiff: origin.x - table.x,
      yDiff: origin.y - table.y,
      group,
      error: "",
      items: groups.map(item => ({
        group: item, table: tablesById.get(item.dataset.tableId), nextSibling: item.nextSibling
      }))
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
      return;
    }

    if (!tableMoving || !tableMoving.group.isConnected || event.pointerId !== tableMoving.pointerId) return;
    if (!tableMoving.positions && !hasDragged(event, tableMoving)) return;
    previewMovement(event, tableMoving);
  });

  svg.addEventListener("pointerup", event => {
    if (objectMoving?.pointerId === event.pointerId) {
      const drag = objectMoving;
      if (drag.group.isConnected && (drag.positioned || hasDragged(event, drag))) previewObjectMovement(event, drag);
      objectMoving = null;
      svg.classList.remove("dragging");
      if (!drag.group.isConnected) return;
      if (drag.positioned) moveRoomObject(drag.positioned, drag.error);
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
      return;
    }

    if (!tableMoving || event.pointerId !== tableMoving.pointerId) return;
    const drag = tableMoving;
    if (drag.group.isConnected && (drag.positions || hasDragged(event, drag))) previewMovement(event, drag);
    tableMoving = null;
    svg.classList.remove("dragging");
    drag.outline?.remove();
    if (!drag.group.isConnected) return;
    if (drag.positions) moveTables(drag.positions, drag.error);
    else selectTable(drag.table.id, event.shiftKey);
  });

  function cancelDrag(event) {
    if (objectMoving?.pointerId === event.pointerId) {
      const drag = objectMoving;
      if (drag.positioned && drag.group.parentNode === svg) {
        setRoomObjectPosition(drag.group, drag.object);
        drag.group.classList.toggle("placement-conflict", drag.wasInvalid);
        svg.insertBefore(drag.group, drag.nextSibling);
      }
      objectMoving = null;
      svg.classList.remove("dragging");
      showMoveError("");
      return;
    }
    if (areaSelecting?.pointerId === event.pointerId) {
      areaSelecting.rectangle?.remove();
      areaSelecting = null;
      return;
    }
    if (!tableMoving || event.pointerId !== tableMoving.pointerId) return;
    restoreMovement(tableMoving);
    tableMoving = null;
    svg.classList.remove("dragging");
    showMoveError("");
  }
  svg.addEventListener("pointercancel", cancelDrag);
  svg.addEventListener("lostpointercapture", cancelDrag);

  // Das Mausrad dreht das ausgewählte Objekt in 90°-Schritten.
  svg.addEventListener("wheel", event => {
    if (tableMoving || objectMoving || areaSelecting || getObjectToPlace() || event.ctrlKey || event.deltaY === 0) return;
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
      placeRoomObject(getObjectPlacement(event, object));
      return;
    }
    const seat = event.target.closest("[data-seat-id]");
    if (seat) selectSeat(seat.dataset.seatId);
  });
  svg.addEventListener("pointerleave", () => {
    if (!getObjectToPlace()) return;
    objectPreview?.remove();
    showMoveError("");
  });
}
