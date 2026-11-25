// Team B: Das SVG zeichnet die Raumdaten. Beim Ziehen wird erst beim Loslassen gespeichert.
import { CHAIR_RADIUS, fitTablePosition } from "./rooms.js";

const SVG_NS = "http://www.w3.org/2000/svg";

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

export function renderRoom(svg, room, students, assignments = {}, selection = {}) {
  const focusedSeat = document.activeElement?.dataset.seatId;
  svg.replaceChildren();
  svg.setAttribute("viewBox", `0 0 ${room.widthCm} ${room.heightCm}`);
  const studentsById = new Map(students.map(student => [student.id, student.name]));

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
    addText(group, `T${tableIndex + 1}`, {
      x: table.width / 2, y: table.height / 2, class: "table-label",
      transform: `rotate(${-table.rotation}, ${table.width / 2}, ${table.height / 2})`
    });

    table.seats.forEach((seat, seatIndex) => {
      const name = studentsById.get(assignments[seat.id]);
      const fixed = selection.fixedSeats?.includes(seat.id);
      const selected = selection.seatId === seat.id;
      const label = `Tisch ${tableIndex + 1}, Platz ${seatIndex + 1} · ${name ?? "frei"}${fixed ? " (fixiert)" : ""}`;
      const chair = svgElement("g", {
        transform: `translate(${seat.x} ${seat.y}) rotate(${-table.rotation})`,
        "data-seat-id": seat.id,
        class: `seat${fixed ? " fixed" : ""}${selected ? " selected" : ""}`,
        tabindex: 0, role: "button", "aria-label": label, "aria-pressed": selected
      });

      const title = svgElement("title");
      title.textContent = label;
      chair.append(title, svgElement("circle", { r: CHAIR_RADIUS, class: "chair" }));

      // Lange Namen stehen vollständig im Tooltip, im Platzmenü und in der Druckliste.
      const shortName = name?.length > 8 ? name.slice(0, 7) + "…" : name;
      const labelSize = shortName?.length >= 8 ? { textLength: 41, lengthAdjust: "spacingAndGlyphs" } : {};
      if (name) addText(chair, seatIndex + 1, { x: 0, y: -9, class: "chair-label chair-number" });
      addText(chair, shortName ?? seatIndex + 1, { x: 0, y: name ? 5 : 1, class: "chair-label", ...labelSize });
      group.append(chair);
      if (seat.id === focusedSeat) seatToFocus = chair;
    });
    svg.append(group);
  });
  seatToFocus?.focus({ preventScroll: true });
}

export function connectRoomEditor(svg, { getRoom, selectTable, selectSeat, moveTable }) {
  let drag;

  function roomPoint(event) {
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  }

  svg.addEventListener("pointerdown", event => {
    const group = event.target.closest("[data-table-id]");
    if (drag || event.button !== 0 || !group || event.target.closest("[data-seat-id]")) return;
    const table = getRoom().tables.find(item => item.id === group.dataset.tableId);
    const origin = roomPoint(event);
    drag = { group, table, origin, pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY };
    svg.setPointerCapture(event.pointerId);
  });

  svg.addEventListener("pointermove", event => {
    if (!drag || !drag.group.isConnected || event.pointerId !== drag.pointerId) return;
    // Ein kleiner Abstand unterscheidet einen Klick vom Ziehen.
    if (!drag.position && Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY) < 4) return;
    const point = roomPoint(event);
    const x = Math.round(drag.table.x + point.x - drag.origin.x);
    const y = Math.round(drag.table.y + point.y - drag.origin.y);
    drag.position = fitTablePosition(getRoom(), drag.table, x, y);
    drag.group.setAttribute("transform", tableTransform(drag.table, drag.position.x, drag.position.y));
    svg.classList.add("dragging");
  });

  svg.addEventListener("pointerup", event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const { group, table, position } = drag;
    drag = null;
    svg.classList.remove("dragging");
    if (!group.isConnected) return;
    if (position) moveTable(table.id, position);
    else selectTable(table.id);
  });

  function cancelDrag(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    drag.group.setAttribute("transform", tableTransform(drag.table));
    drag = null;
    svg.classList.remove("dragging");
  }
  svg.addEventListener("pointercancel", cancelDrag);
  svg.addEventListener("lostpointercapture", cancelDrag);

  svg.addEventListener("click", event => {
    const seat = event.target.closest("[data-seat-id]");
    if (seat) selectSeat(seat.dataset.seatId);
  });
  svg.addEventListener("keydown", event => {
    const seat = event.target.closest("[data-seat-id]");
    if (!seat || (event.key !== "Enter" && event.key !== " ")) return;
    event.preventDefault();
    selectSeat(seat.dataset.seatId);
  });
}
