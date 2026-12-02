// Team B: Das SVG zeichnet die Raumdaten. Beim Ziehen wird erst beim Loslassen gespeichert.
import { CHAIR_RADIUS, fitTablePosition } from "./rooms.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const CHAIR_HALF_LENGTH = 16;
const CHAIR_LINE_OFFSET_Y = -18;
const NAME_FONT_SIZE = 12;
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

function tableTransform(table, x = table.x, y = table.y) {
  return `translate(${x} ${y}) rotate(${table.rotation}, ${table.width / 2}, ${table.height / 2})`;
}

function fitSeatName(name, width, height, measure) {
  const words = name.trim().split(/\s+/);
  const availableWidth = width - 2 * NAME_PADDING;
  const availableHeight = height - 2 * NAME_PADDING;

  function sizeFor(lines) {
    const widestLine = Math.max(...lines.map(line => measure.measureText(line).width));
    return Math.min(NAME_FONT_SIZE, NAME_FONT_SIZE * availableWidth / widestLine,
      availableHeight / (lines.length * NAME_LINE_HEIGHT));
  }

  let lines = [words.join(" ")];
  let fontSize = sizeFor(lines);
  for (let split = 1; split < words.length && fontSize < NAME_FONT_SIZE; split++) {
    const candidate = [words.slice(0, split).join(" "), words.slice(split).join(" ")];
    const candidateSize = sizeFor(candidate);
    if (candidateSize > fontSize) {
      lines = candidate;
      fontSize = candidateSize;
    }
  }
  return { lines, fontSize };
}

function addSeatName(group, table, seatIndex, name, measure) {
  const seatWidth = table.width / table.seats.length;
  const centerX = (seatIndex + 0.5) * seatWidth;
  const centerY = table.height / 2;
  const quarterTurn = table.rotation % 180 !== 0;
  const width = quarterTurn ? table.height : seatWidth;
  const height = quarterTurn ? seatWidth : table.height;
  const { lines, fontSize } = fitSeatName(name, width, height, measure);
  const transform = `rotate(${-table.rotation}, ${centerX}, ${centerY})`;
  const lineHeight = fontSize * NAME_LINE_HEIGHT;
  const firstLineY = centerY - (lines.length - 1) * lineHeight / 2;
  lines.forEach((line, index) => {
    addText(group, line, {
      x: centerX, y: firstLineY + index * lineHeight, transform,
      class: "table-label", "font-size": fontSize, "aria-hidden": true
    });
  });
}

export function renderRoom(svg, room, students, assignments = {}, selection = {}) {
  const focusedSeat = document.activeElement?.dataset.seatId;
  svg.replaceChildren();
  svg.setAttribute("viewBox", `0 0 ${room.widthCm} ${room.heightCm}`);
  const studentsById = new Map(students.map(student => [student.id, student.name]));
  const measure = document.createElement("canvas").getContext("2d");
  measure.font = `bold ${NAME_FONT_SIZE}px ${getComputedStyle(svg).fontFamily}`;

  svg.append(svgElement("rect", {
    x: 3, y: 3, width: room.widthCm - 6, height: room.heightCm - 6, class: "room-border"
  }));

  const boardWidth = Math.min(230, room.widthCm * 0.4);
  const boardX = (room.widthCm - boardWidth) / 2;
  svg.append(svgElement("rect", {
    x: boardX, y: 12, width: boardWidth, height: 42, rx: 4, class: "board"
  }));
  addText(svg, "TAFEL", {
    x: room.widthCm / 2, y: 36, class: "board-label", "font-size": Math.min(20, boardWidth / 3.4)
  });

  let seatToFocus;
  room.tables.forEach((table, tableIndex) => {
    const group = svgElement("g", {
      transform: tableTransform(table),
      "data-table-id": table.id,
      class: table.id === selection.tableId ? "table selected" : "table"
    });
    group.append(svgElement("rect", {
      x: 0, y: 0, width: table.width, height: table.height, rx: 5, class: "table-top"
    }));

    table.seats.forEach((seat, seatIndex) => {
      const name = studentsById.get(assignments[seat.id]);
      if (name) addSeatName(group, table, seatIndex, name, measure);
      const fixed = selection.fixedSeats?.includes(seat.id);
      const selected = selection.seatId === seat.id;
      const label = `Tisch ${tableIndex + 1}, Platz ${seatIndex + 1} · ${name ?? "frei"}${fixed ? " (fixiert)" : ""}`;
      const chair = svgElement("g", {
        transform: `translate(${seat.x} ${seat.y})`,
        "data-seat-id": seat.id,
        class: `seat${fixed ? " fixed" : ""}${selected ? " selected" : ""}`,
        tabindex: 0, role: "button", "aria-label": label, "aria-pressed": selected
      });

      const title = svgElement("title");
      title.textContent = label;
      chair.append(title, svgElement("rect", {
        x: -CHAIR_RADIUS, y: -CHAIR_RADIUS,
        width: 2 * CHAIR_RADIUS, height: 2 * CHAIR_RADIUS, fill: "transparent"
      }), svgElement("line", {
        x1: -CHAIR_HALF_LENGTH, y1: CHAIR_LINE_OFFSET_Y,
        x2: CHAIR_HALF_LENGTH, y2: CHAIR_LINE_OFFSET_Y, class: "chair"
      }));
      group.append(chair);
      if (seat.id === focusedSeat) seatToFocus = chair;
    });
    svg.append(group);
  });
  seatToFocus?.focus({ preventScroll: true });
}

export function connectRoomEditor(svg, { getRoom, selectTable, selectSeat, moveTable, rotateSelectedTable }) {
  // Beim Ziehen bleibt der beim Antippen erfasste Abstand zur Tischecke erhalten.
  let tableMoving;
  let pressedOnBackground = false;
  let lastWheelTime = -Infinity;

  function roomPoint(event) {
    const point = new DOMPoint(event.clientX, event.clientY);
    return point.matrixTransform(svg.getScreenCTM().inverse());
  }

  svg.addEventListener("pointerdown", event => {
    if (tableMoving || event.button !== 0) return;
    const group = event.target.closest("[data-table-id]");
    pressedOnBackground = !group;
    if (!group || event.target.closest("[data-seat-id]")) return;
    const table = getRoom().tables.find(item => item.id === group.dataset.tableId);
    const { x, y } = roomPoint(event);
    tableMoving = {
      id: table.id,
      xDiff: x - table.x,
      yDiff: y - table.y,
      group,
      originalTransform: group.getAttribute("transform"),
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY
    };
    svg.setPointerCapture(event.pointerId);
  });

  svg.addEventListener("pointermove", event => {
    if (!tableMoving || !tableMoving.group.isConnected || event.pointerId !== tableMoving.pointerId) return;
    // Ein kleiner Abstand unterscheidet einen Klick vom Ziehen.
    if (!tableMoving.position && Math.hypot(event.clientX - tableMoving.clientX, event.clientY - tableMoving.clientY) < 4) return;
    const room = getRoom();
    const table = room.tables.find(item => item.id === tableMoving.id);
    const { x, y } = roomPoint(event);
    const nextX = Math.round(x - tableMoving.xDiff);
    const nextY = Math.round(y - tableMoving.yDiff);
    const position = fitTablePosition(room, table, nextX, nextY);
    tableMoving.position = position;
    tableMoving.group.setAttribute("transform", tableTransform(table, position.x, position.y));
    svg.classList.add("dragging");
  });

  svg.addEventListener("pointerup", event => {
    if (!tableMoving || event.pointerId !== tableMoving.pointerId) return;
    const { group, id, position } = tableMoving;
    tableMoving = null;
    svg.classList.remove("dragging");
    if (!group.isConnected) return;
    if (position) moveTable(id, position);
    else selectTable(id);
  });

  function cancelDrag(event) {
    if (!tableMoving || event.pointerId !== tableMoving.pointerId) return;
    tableMoving.group.setAttribute("transform", tableMoving.originalTransform);
    tableMoving = null;
    svg.classList.remove("dragging");
  }
  svg.addEventListener("pointercancel", cancelDrag);
  svg.addEventListener("lostpointercapture", cancelDrag);

  // Adams Mausradsteuerung dreht den ausgewählten Tisch in 90°-Schritten.
  svg.addEventListener("wheel", event => {
    if (tableMoving || event.ctrlKey || event.deltaY === 0) return;
    const group = event.target.closest(".table.selected[data-table-id]");
    if (!group) return;

    event.preventDefault();
    const now = performance.now();
    if (now - lastWheelTime < 250) return;
    lastWheelTime = now;
    rotateSelectedTable(event.deltaY > 0 ? 90 : -90);
  }, { passive: false });

  svg.addEventListener("click", event => {
    // Nach dem Ziehen kann durch Pointer Capture das SVG das Klickziel sein.
    const clickedBackground = pressedOnBackground && !event.target.closest("[data-table-id]");
    pressedOnBackground = false;
    const seat = event.target.closest("[data-seat-id]");
    if (seat) selectSeat(seat.dataset.seatId);
    else if (clickedBackground) selectTable("");
  });
  svg.addEventListener("keydown", event => {
    const seat = event.target.closest("[data-seat-id]");
    if (!seat || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    selectSeat(seat.dataset.seatId);
  });
}
