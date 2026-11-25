// Team B: SVG zeigt den Zustand an.
const SVG_NS = "http://www.w3.org/2000/svg";

let lastWheelTime = 0;   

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

export function renderRoom(svg, room, students, assignments = {}, options = {}) {
  const { onTableRotate, onTableSelect, selectedTableId } = options;

  svg.replaceChildren();
  svg.setAttribute("viewBox", `0 0 ${room.widthCm} ${room.heightCm}`);
  const studentsById = new Map(students.map(student => [student.id, student.name]));


  const roomBorder = svgElement("rect", {
    x: 3, y: 3, width: room.widthCm - 6, height: room.heightCm - 6,
    class: "room-border",
    "pointer-events": "all"
  });
  roomBorder.addEventListener("click", () => {
    if (onTableSelect) onTableSelect(null);
  });
  svg.append(roomBorder);

  const boardWidth = Math.min(230, room.widthCm * 0.4);
  const boardX = (room.widthCm - boardWidth) / 2;
  svg.append(svgElement("rect", {
    x: boardX, y: 12, width: boardWidth, height: 42, rx: 4, class: "board"
  }));
  addText(svg, "TAFEL", { x: room.widthCm / 2, y: 40, class: "board-label" });

  for (const table of room.tables) {
    const group = svgElement("g", {
      transform: `translate(${table.x} ${table.y}) rotate(${table.rotation}, ${table.width / 2}, ${table.height / 2})`,
      "data-table-id": table.id
    });

  
    const selected = table.id === selectedTableId;
    const tableTop = svgElement("rect", {
      x: 0, y: 0, width: table.width, height: table.height, rx: 5,
      class: selected ? "table-top selected" : "table-top"
    });
    tableTop.addEventListener("click", () => {
      if (onTableSelect) onTableSelect(selected ? null : table.id);
    });

    // Mausrad (0-360° in 1-Schritt) umändern
    group.addEventListener("wheel", event => {
      if (!selected) return;                    
      event.preventDefault();                   
      const now = Date.now();
      if (now - lastWheelTime < 250) return;    
      lastWheelTime = now;
      if (onTableRotate) onTableRotate(table.id, event.deltaY > 0 ? 90 : -90);
    });

    group.append(tableTop);                     

    for (const seat of table.seats) {
      group.append(svgElement("circle", {
        cx: seat.x, cy: seat.y, r: 23, class: "chair", "data-seat-id": seat.id
      }));
      const name = studentsById.get(assignments[seat.id]) || "–";
      addText(group, name.length > 8 ? name.slice(0, 7) + "…" : name, {
        x: seat.x, y: seat.y + 1, class: "chair-label",
        transform: `rotate(${-table.rotation} ${seat.x} ${seat.y})`  
      });
    }
    svg.append(group);
  }
}