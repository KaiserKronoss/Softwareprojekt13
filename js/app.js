import { state } from "../data/example-project.js";
import { renderStudents, addStudent } from "./students.js";
import { getSeats, rotateTable } from "./rooms.js";
import { renderRoom } from "./editor.js";
import { generateSeating } from "./seating.js";

const elements = {
  info: document.getElementById("project-info"),
  studentList: document.getElementById("student-list"),
  roomSvg: document.getElementById("room-svg"),
  status: document.getElementById("status"),
  addStudentForm: document.getElementById("add-student-form"),
  studentName: document.getElementById("student-name"),
  shuffleButton: document.getElementById("shuffle-btn"),
  printButton: document.getElementById("print-btn")
};

let selectedTableId = null;   

function showStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.status.classList.toggle("error", isError);
} 

// Informationsanzeige bezüglich des Rotierens
function handleTableSelect(tableId) {
  selectedTableId = tableId;
  showStatus(tableId
    ? "Tisch ausgewählt – Mausrad oder R zum Drehen, Esc zum Abwählen."
    : "Auswahl aufgehoben.");
  render();
}

// Ausführung der Rotation
function handleTableRotate(tableId, degrees) {
  perform(() => rotateTable(state.room, tableId, degrees));
}

function render() {
  elements.info.textContent = `${state.className} · ${state.room.name} · ${state.students.length} Schüler`;
  renderStudents(elements.studentList, state.students);
  renderRoom(elements.roomSvg, state.room, state.students, state.assignments, {
    selectedTableId,
    onTableSelect: handleTableSelect,
    onTableRotate: handleTableRotate
  });
}

function perform(action) {
  try {
    action();
    render();
  } catch (error) {
    showStatus(error.message, true);
  }
}

elements.addStudentForm.addEventListener("submit", event => {
  event.preventDefault();
  const name = elements.studentName.value.trim();
  if (!name) return;
  perform(() => {
    addStudent(state, name);
    elements.studentName.value = "";
    showStatus("Schüler hinzugefügt.");
  });
});

// Knopf zum Durchmixen des Sitzplans
elements.shuffleButton.addEventListener("click", () => {
  perform(() => {
    state.assignments = generateSeating(state.students, getSeats(state.room));
    showStatus("Neue Verteilung erstellt.");
  });
});

elements.printButton.addEventListener("click", () => window.print());

// Zuordnung der Funktionen zu den Knöpfen
document.addEventListener("keydown", event => {
  if (event.target.matches("input, textarea")) return;   

  if (event.key === "Escape") {
    handleTableSelect(null);
  } else if ((event.key === "r" || event.key === "R") && selectedTableId) {
    handleTableRotate(selectedTableId, event.shiftKey ? -90 : 90);
  }
});

render();
showStatus("Beispielprojekt geladen.");